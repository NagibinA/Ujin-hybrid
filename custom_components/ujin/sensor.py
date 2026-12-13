"""Sensor platform for Ujin Smart Home."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    DOMAIN,
    IP_ADDRESS_KEY,
    SECRET_KEYS,
    SIGNAL_DEVICE_ADDED,
)
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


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
            signals = dev.get("signals", {})
            
            # Диагностика создается для всех устройств
            diag_uid = f"{dev['id']}_diagnostics"
            if diag_uid not in entities:
                ent_diag = UjinDiagnosticsSensor(coordinator, dev, hub, entry.entry_id)
                entities[diag_uid] = ent_diag
                new_entities.append(ent_diag)

            if IP_ADDRESS_KEY in signals:
                unique_id = f"{dev['id']}_ip"
                if unique_id not in entities:
                    ent = UjinIpSensor(coordinator, dev, hub, entry.entry_id)
                    entities[unique_id] = ent
                    new_entities.append(ent)

            unique_id = f"{dev['id']}_transport"
            if unique_id not in entities:
                ent = UjinTransportSensor(coordinator, dev, hub, entry.entry_id)
                entities[unique_id] = ent
                new_entities.append(ent)

            if not is_known_model(dev.get("_model")):
                continue

            # Манифестные сенсоры
            for spec in manifest_specs(dev, "sensors"):
                if spec.unique_id in entities:
                    continue
                dev_class = (
                    getattr(SensorDeviceClass, spec.device_class)
                    if spec.device_class else None
                )
                ent = UjinSensor(
                    coordinator, dev, hub, entry.entry_id, spec,
                    device_class=dev_class,
                )
                entities[spec.unique_id] = ent
                new_entities.append(ent)

            # Манифестные счетчики
            for spec in manifest_specs(dev, "meters"):
                if spec.unique_id in entities:
                    continue
                dev_class = (
                    getattr(SensorDeviceClass, spec.device_class)
                    if spec.device_class else None
                )
                state_class = (
                    getattr(SensorStateClass, spec.state_class)
                    if spec.state_class else SensorStateClass.TOTAL_INCREASING
                )
                ent = UjinMeterSensor(
                    coordinator, dev, hub, entry.entry_id, spec,
                    device_class=dev_class, state_class=state_class,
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


class UjinSensor(UjinEntity, SensorEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec, device_class=None):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        self._attr_device_class = device_class
        self._attr_native_unit_of_measurement = spec.unit
        if device_class is not None:
            self._attr_state_class = SensorStateClass.MEASUREMENT
        if spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC
        if spec.icon:
            self._attr_icon = spec.icon
        self._value_map = spec.value_map
        self._is_text = spec.text

    @property
    def native_value(self) -> str | float | None:
        raw_val = self._signals.get(self._signal_key)
        if raw_val is None:
            return None
            
        # Если это текстовый сенсор, возвращаем строку как есть
        if self._is_text:
            return str(raw_val)
            
        # Применяем словарь, если он есть
        if self._value_map:
            try:
                int_val = int(raw_val)
                if str(int_val) in self._value_map:
                    return self._value_map[str(int_val)]
            except (ValueError, TypeError):
                pass
                
        return _as_float(raw_val)


class UjinMeterSensor(UjinEntity, SensorEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec,
                 device_class=None, state_class=None):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        self._attr_device_class = device_class
        self._attr_native_unit_of_measurement = spec.unit
        self._attr_state_class = state_class or SensorStateClass.TOTAL_INCREASING
        if spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC
        if spec.icon:
            self._attr_icon = spec.icon

    @property
    def native_value(self) -> float | None:
        return _as_float(self._signals.get(self._signal_key))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"signal": self._signal_key}


class UjinIpSensor(UjinEntity, SensorEntity):
    _attr_name = "IP-адрес"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_icon = "mdi:ip-network"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_ip"

    @property
    def native_value(self) -> str | None:
        value = self._signals.get(IP_ADDRESS_KEY)
        if value:
            return str(value).strip()
        return None


class UjinTransportSensor(UjinEntity, SensorEntity):
    _attr_name = "Transport Mode"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_icon = "mdi:swap-horizontal"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_transport"

    @property
    def available(self) -> bool:
        return True

    @property
    def native_value(self) -> str:
        return {"local": "Local", "cloud": "Cloud"}.get(self._transport, self._transport)


class UjinDiagnosticsSensor(UjinEntity, SensorEntity):
    _attr_translation_key = "diagnostics"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_icon = "mdi:information-outline"
    _attr_entity_registry_enabled_default = True

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_diagnostics"

    @property
    def native_value(self) -> str | None:
        model = self._dev.get("_model") or "?"
        ver = self._signals.get("ver")
        return f"{model} / {ver}" if ver not in (None, "") else model

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs: dict[str, Any] = {
            key: value
            for key, value in self._signals.items()
            if key not in SECRET_KEYS
        }
        attrs["_model"] = self._dev.get("_model")
        attrs["_transport"] = self._transport
        attrs["_is_online"] = self._dev.get("_is_online")
        return attrs