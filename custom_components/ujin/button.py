"""Button platform for UJIN (manifest buttons + raw packet download)."""
from __future__ import annotations

import json
import logging
from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator = data["coordinator"]
    hub = data.get("hub")
    entities: dict[str, Any] = {}

    @callback
    def add_device_entities() -> None:
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_device_entities()
        )

    async def _async_add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            # Кнопка скачивания сырого пакета (для всех устройств)
            raw_uid = f"{dev['id']}_raw_packet"
            if raw_uid not in entities:
                ent = UjinRawPacketButton(coordinator, dev, hub, entry.entry_id)
                entities[raw_uid] = ent
                new_entities.append(ent)

            # Манифестные кнопки
            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "buttons"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinManifestButton(
                    coordinator, dev, hub, entry.entry_id, spec
                )
                entities[spec.unique_id] = ent
                new_entities.append(ent)

        if new_entities:
            async_add_entities(new_entities)

    add_device_entities()
    entry.async_on_unload(
        async_dispatcher_connect(
            hass, SIGNAL_DEVICE_ADDED, lambda _serial: add_device_entities()
        )
    )
    entry.async_on_unload(coordinator.async_add_listener(add_device_entities))


class UjinManifestButton(UjinEntity, ButtonEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        else:
            self._attr_name = spec.signal
        if spec.icon:
            self._attr_icon = spec.icon
        if spec.category == "config":
            self._attr_entity_category = EntityCategory.CONFIG
        elif spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    async def async_press(self) -> None:
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: 1},
        )


class UjinRawPacketButton(UjinEntity, ButtonEntity):
    """Кнопка для скачивания последнего сырого пакета устройства."""
    
    _attr_name = "Скачать сырой пакет"
    _attr_icon = "mdi:download"
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_raw_packet"
        self._is_cloud = True  # Кнопка не зависит от облака/локали

    @property
    def available(self) -> bool:
        # Кнопка доступна, только если есть last_raw
        device = self._hub.devices.get(self._serial) if self._hub else None
        return device is not None and bool(device.last_raw)

    async def async_press(self) -> None:
        device = self._hub.devices.get(self._serial) if self._hub else None
        if device is None or not device.last_raw:
            _LOGGER.warning("UJIN: no raw packet for device %s", self._serial)
            return
        
        path = self.hass.config.path(f"ujin_raw_{self._serial}.json")
        try:
            import json
            # Сохраняем в executor, чтобы не блокировать event loop
            await self.hass.async_add_executor_job(
                _write_json_file, path, device.last_raw
            )
            _LOGGER.info("UJIN: raw packet saved to %s", path)
        except Exception as err:
            _LOGGER.error("UJIN: failed to save raw packet: %s", err)


def _write_json_file(path: str, data: Any) -> None:
    """Вспомогательная функция для записи JSON в файл (в executor)."""
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)