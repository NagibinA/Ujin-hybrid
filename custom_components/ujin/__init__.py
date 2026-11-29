"""The Ujin Smart Home integration: local UDP + cloud, merged."""
from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_EMAIL
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.helpers.entity_registry import RegistryEntryDisabler
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import TokenExpiredError, UjinApiClient
from .const import (
    CURATED_SENSOR_KEYS,
    DEFAULT_PORT,
    DOMAIN,
    PLATFORMS,
    SIGNAL_DEVICE_ADDED,
    SIGNAL_DEVICE_UPDATED,
)
from .hub import UjinHub

_LOGGER = logging.getLogger(__name__)

INTEGRATION_BUILD = "merged-14 (2026-11-29)"
SCAN_INTERVAL = timedelta(seconds=60)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hass.data.setdefault(DOMAIN, {})
    _LOGGER.info("Ujin integration build %s starting", INTEGRATION_BUILD)
    _disable_legacy_raw_sensors(hass, entry)

    is_local_only = entry.data.get("connection_mode") == "local"

    api_client = None
    if not is_local_only:
        api_client = UjinApiClient(email=entry.data.get(CONF_EMAIL))
        if token := entry.data.get("token"):
            api_client._token = token
        try:
            await api_client._get_apartments()
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Failed to refresh Ujin objects: %s", err)

    data = hass.data[DOMAIN][entry.entry_id] = {
        "api": api_client,
        "hub": None,
        "coordinator": None,
        "dev_by_serial": {},
        "all_known_devices": [],
    }

    hub = UjinHub(hass, entry, entry.data.get("port", DEFAULT_PORT))
    await hub.async_start()
    data["hub"] = hub

    dev_by_serial: dict[int, dict[str, Any]] = data["dev_by_serial"]
    hidden_ids = set(entry.options.get("hidden_devices", []))

    _hidden_names = entry.options.get("hidden_names", {})
    _migrated_names = {
        dev_id: (name if dev_id in name else f"{name} ({dev_id})")
        for dev_id, name in _hidden_names.items()
    }
    if _migrated_names != _hidden_names:
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, "hidden_names": _migrated_names}
        )

    def _known_name(serial: int) -> str | None:
        serial_str = str(serial)
        for item in data["all_known_devices"]:
            if item["id"] == serial_str:
                return item["name"]
        return None

    def _local_transport(serial: int) -> str:
        device = hub.devices.get(serial)
        if device is None or not device.available:
            return "cloud"
        return "local"

    def _signals_from_entries(entries: list[dict[str, Any]]) -> list[tuple[str, Any]]:
        out: list[tuple[str, Any]] = []
        for item in entries:
            controls = item.get("controls") or []
            value = controls[0].get("value") if controls else None
            if value is not None:
                out.append((item["signal"], value))
        return out

    def _merge_cloud_group(records: list[dict[str, Any]]) -> dict[str, Any] | None:
        head = records[0]
        dev_id = str(head["id"])
        serial = int(dev_id)
        if dev_id in hidden_ids:
            dev_by_serial.pop(serial, None)
            return None
        management = head.get("management") or {}
        local = management.get("local") or {}
        room = head.get("room") or {}
        dev = dev_by_serial.get(serial)
        if dev is None:
            dev = dev_by_serial[serial] = {"id": dev_id, "signals": {}, "entries": []}
        entries = []
        for record in records:
            signal = record.get("signal")
            if not signal:
                continue
            entries.append(
                {
                    "signal": signal,
                    "name": record.get("name"),
                    "controls": record.get("controls") or [],
                }
            )
        dev["entries"] = entries
        dev["name"] = head.get("device_name") or dev.get("name") or f"UJIN {dev_id}"
        dev["_model"] = head.get("model") or dev.get("_model") or ""
        dev["_room_name"] = room.get("title") or dev.get("_room_name")
        # Имя дома приходит из api.get_devices() (_area_name из профиля
        # объектов). Пока его нет — дефолт "Ujin".
        dev["_area_name"] = head.get("_area_name") or dev.get("_area_name") or "Ujin"
        dev["_is_online"] = head.get("status") == "ok"
        dev["_status_title"] = head.get("status_title") or ""
        dev["_area_guid"] = head.get("_area_guid") or dev.get("_area_guid")
        dev["_management_local"] = local

        local_device = hub.devices.get(serial)
        for signal, value in _signals_from_entries(entries):
            if local_device is not None:
                # Локальное значение важнее. Но облачные-only ключи
                # (например, kvh-t1) обновляем при каждом опросе — иначе
                # счётчик замрёт на первом засеянном значении.
                if signal not in local_device.local_keys:
                    if local_device.signals.get(signal) != value:
                        _LOGGER.debug(
                            "UJIN cloud update %s: %s: %s -> %s",
                            serial,
                            signal,
                            local_device.signals.get(signal),
                            value,
                        )
                    local_device.signals[signal] = value
            else:
                if dev["signals"].get(signal) != value:
                    _LOGGER.debug(
                        "UJIN cloud update %s (cloud-only): %s: %s -> %s",
                        serial,
                        signal,
                        dev["signals"].get(signal),
                        value,
                    )
                dev["signals"][signal] = value
        if local_device is not None:
            dev["signals"] = local_device.signals
        dev["_transport"] = _local_transport(serial)
        if local.get("ip") and local.get("token"):
            hub.seed_credentials(serial, local["token"], local["ip"], dev["_model"])
        return dev

    def _sync_local_into_dev(serial: int) -> dict[str, Any] | None:
        """Синхронизирует локальные сигналы устройства в запись координатора.

        Создаёт запись, если её ещё нет (виртуальные датчики, локальные-only
        устройства). Возвращает запись или None, если устройства нет в хабе
        либо оно скрыто.
        """
        if str(serial) in hidden_ids:
            return None
        device = hub.devices.get(serial)
        if device is None:
            return None
        dev = dev_by_serial.get(serial)
        if dev is None:
            dev = dev_by_serial[serial] = {
                "id": str(serial),
                "signals": {},
                "entries": [],
                "name": _known_name(serial) or f"UJIN {serial}",
                "_model": device.model,
                "_area_name": "Ujin",
            }
        else:
            if not dev.get("_model"):
                dev["_model"] = device.model
        dev["signals"] = device.signals
        dev["_transport"] = _local_transport(serial)
        return dev

    async def async_update_data() -> list[dict[str, Any]]:
        cloud_devices = []

        if api_client is not None:
            try:
                # Облако кэширует список устройств внутри сессии: свежие значения
                # приходят только после обновления объектов квартиры (такое же
                # поведение наблюдалось при старте интеграции). Прокачиваем
                # сессию перед каждым опросом. Если nonce в api.py решит
                # проблему кэша — эту строку можно будет убрать.
                await api_client._get_apartments()
                cloud_devices = await api_client.get_devices()
            except TokenExpiredError:
                entry.async_start_reauth(hass)
                raise UpdateFailed("Ujin token expired; reauthentication requested") from None
            except Exception as err:  # noqa: BLE001
                raise UpdateFailed(f"Error communicating with Ujin API: {err}") from err

            data["all_known_devices"] = [
                {
                    "id": str(record["id"]),
                    "name": record.get("device_name") or f"UJIN {record['id']}",
                }
                for record in cloud_devices
            ]

        groups: dict[str, list[dict[str, Any]]] = {}
        for record in cloud_devices:
            groups.setdefault(str(record["id"]), []).append(record)

        present: set[str] = set()
        for dev_id, records in groups.items():
            dev = _merge_cloud_group(records)
            if dev is not None:
                present.add(dev_id)

        # Локальные устройства, которых нет в облаке.
        for serial, device in list(hub.devices.items()):
            dev_id = str(serial)
            if dev_id in present or dev_id in hidden_ids:
                continue
            dev = _sync_local_into_dev(serial)
            if dev is not None:
                present.add(dev_id)

        # Удаляем устройства, которых нет ни в облаке, ни локально.
        for serial in list(dev_by_serial):
            if str(dev_by_serial[serial]["id"]) not in present:
                dev_by_serial.pop(serial)

        # ГЛАВНОЕ: для всех устройств, которые есть локально, приоритет у
        # локальных сигналов. Облачные значения остаются только там, где
        # локальных нет: alarm, en-bz, int-sen, rele-w не затираются облаком.
        for serial, dev in dev_by_serial.items():
            local_device = hub.devices.get(serial)
            if local_device is not None:
                for key, value in local_device.signals.items():
                    dev["signals"][key] = value
                dev["_transport"] = _local_transport(serial)
            else:
                dev["_transport"] = "cloud"

        result = list(dev_by_serial.values())
        _sync_registry(hass, entry, result)
        return result

    coordinator = DataUpdateCoordinator(
        hass,
        _LOGGER,
        name="ujin",
        update_interval=SCAN_INTERVAL,
        update_method=async_update_data,
        config_entry=entry,
    )
    data["coordinator"] = coordinator

    @callback
    def _on_local_device_added(serial: int) -> None:
        _sync_local_into_dev(int(serial))
        coordinator.async_set_updated_data(list(dev_by_serial.values()))

    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_DEVICE_ADDED, _on_local_device_added)
    )

    @callback
    def _on_local_device_updated(serial: int) -> None:
        dev = _sync_local_into_dev(int(serial))
        if dev is None:
            return
        coordinator.async_set_updated_data(list(dev_by_serial.values()))

    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_DEVICE_UPDATED, _on_local_device_updated)
    )

    await coordinator.async_refresh()
    if coordinator.last_exception is not None:
        _LOGGER.warning(
            "Initial Ujin cloud refresh failed: %s", coordinator.last_exception
        )

    # Если локальные устройства уже были восстановлены из storage до первого
    # облачного опроса — вталкиваем их в координатор сейчас, чтобы сущности
    # не ждали 60 секунд.
    if any(_sync_local_into_dev(serial) for serial in list(hub.devices)):
        coordinator.async_set_updated_data(list(dev_by_serial.values()))

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_update_listener))
    return True


def _sync_registry(hass: HomeAssistant, entry: ConfigEntry, devices: list[dict[str, Any]]) -> None:
    area_reg = ar.async_get(hass)
    dev_reg = dr.async_get(hass)
    for dev in devices:
        room = dev.get("_room_name")
        area_name = dev.get("_area_name") or "Ujin"
        full = f"{area_name} - {room}" if room else area_name
        area = area_reg.async_get_or_create(full)
        device_entry = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, str(dev["id"]))},
            suggested_area=area.name,
            name=dev.get("name"),
            manufacturer="Ujin",
            model=dev.get("_model") or None,
        )
        name = dev.get("name")
        if name and not device_entry.name_by_user and device_entry.name != name:
            dev_reg.async_update_device(device_entry.id, name=name)
        model = dev.get("_model") or None
        if model and device_entry.model != model:
            dev_reg.async_update_device(device_entry.id, model=model)

        # Устройство могло быть зарегистрировано до первого облачного опроса
        # (локальный старт раньше облака) и попало в зону по умолчанию "Ujin"
        # без помещения. Переносим в рассчитанную зону. Старые зоны вида
        # "Ujin - Прихожая" тоже переносим в "<дом> - Прихожая". Если
        # пользователь перетащил устройство в свою зону — не трогаем.
        current = (
            area_reg.async_get_area(device_entry.area_id)
            if device_entry.area_id
            else None
        )
        if (
            current is None
            or current.name == "Ujin"
            or current.name.startswith("Ujin - ")
        ):
            if device_entry.area_id != area.id:
                dev_reg.async_update_device(device_entry.id, area_id=area.id)


async def async_send_device_changes(
    hass: HomeAssistant,
    entry_id: str,
    serial: int,
    changes: dict[str, Any],
) -> None:
    data = hass.data[DOMAIN][entry_id]
    hub = data.get("hub")
    device = hub.devices.get(serial) if hub else None
    if device is not None and device.available and device.token:
        try:
            await hub.async_send_changes(serial, changes)
            return
        except HomeAssistantError as err:
            _LOGGER.debug(
                "Local send to %s failed, falling back to cloud: %s", serial, err
            )

    api = data.get("api")
    if api is None:
        _LOGGER.warning(
            "Cannot send command to %s: Local transport failed and Cloud is disabled",
            serial,
        )
        return

    dev = data["dev_by_serial"].get(serial)
    area_guid = dev.get("_area_guid") if dev else None
    for signal, state in changes.items():
        await api.send_device_command(serial, signal, state, area_guid=area_guid)


async def _update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        data = hass.data[DOMAIN].pop(entry.entry_id)
        hub = data.get("hub")
        if hub is not None:
            await hub.async_stop()
        api = data.get("api")
        if api is not None:
            await api.close()
    return unloaded


async def async_remove_config_entry_device(
    hass: HomeAssistant, config_entry: ConfigEntry, device_entry: dr.DeviceEntry
) -> bool:
    serial: int | None = None
    for domain, value in device_entry.identifiers:
        if domain == DOMAIN:
            try:
                serial = int(value)
            except (TypeError, ValueError):
                serial = None
            break
    if serial is None:
        return True

    data = hass.data.get(DOMAIN, {}).get(config_entry.entry_id)

    device_name: str | None = None
    if data is not None:
        dev = data.get("dev_by_serial", {}).pop(serial, None)
        if dev is not None:
            device_name = dev.get("name")
    if device_name is None and data is not None:
        for item in data.get("all_known_devices", []):
            if item["id"] == str(serial):
                device_name = item["name"]
                break
    if device_name is None:
        device_name = device_entry.name_by_user or device_entry.name

    hidden = list(config_entry.options.get("hidden_devices", []))
    if str(serial) not in hidden:
        hidden.append(str(serial))
        names = dict(config_entry.options.get("hidden_names", {}))
        names[str(serial)] = (
            f"{device_name} ({serial})" if device_name else f"Устройство {serial}"
        )
        hass.config_entries.async_update_entry(
            config_entry,
            options={
                **config_entry.options,
                "hidden_devices": hidden,
                "hidden_names": names,
            },
        )

    dr.async_get(hass).async_remove_device(device_entry.id)
    return True


def _disable_legacy_raw_sensors(hass: HomeAssistant, entry: ConfigEntry) -> None:
    registry = er.async_get(hass)
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        if entity.domain != "sensor" or "_" not in entity.unique_id:
            continue
        _, signal_name = entity.unique_id.split("_", 1)
        if signal_name.endswith("_sensor"):
            signal_name = signal_name[: -len("_sensor")]
        if signal_name == "transport":
            continue
        # kvh-* — облачные виртуальные счётчики (controls.type == "graph"),
        # для них сущность теперь создаётся осознанно (UjinMeterSensor).
        if signal_name not in CURATED_SENSOR_KEYS and not signal_name.startswith("kvh-"):
            if entity.disabled_by is None:
                registry.async_update_entity(
                    entity.entity_id,
                    disabled_by=RegistryEntryDisabler.INTEGRATION,
                )
        elif entity.disabled_by == RegistryEntryDisabler.INTEGRATION:
            registry.async_update_entity(entity.entity_id, disabled_by=None)
