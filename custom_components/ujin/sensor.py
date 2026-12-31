"""Sensor platform for Ujin Smart Home."""
from __future__ import annotations

from datetime import datetime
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
from .manifest_entity_base import UjinManifestEntity
from .manifest_time import resolve_utc_offset, sensor_native_value
from .platform_helpers import async_setup_manifest_platforms


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _resolve_device_class(name: str | None) -> SensorDeviceClass | None:
    if not name:
        return None
    member = getattr(SensorDeviceClass, str(name).upper(), None)
    if member is not None:
        return member
    for candidate in SensorDeviceClass:
        if candidate.value == str(name).lower():
            return candidate
    return None


def _resolve_state_class(name: str | None) -> SensorStateClass | None:
    if not name:
        return None
    member = getattr(SensorStateClass, str(name).upper(), None)
    if member is not None:
        return member
    for candidate in SensorStateClass:
        if candidate.value == str(name).lower():
            return candidate
    return None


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
    def add_service_sensors() -> None:
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_service_sensors()
        )

    async def _async_add_service_sensors() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            signals = dev.get("signals", {})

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

        if new_entities:
            async_add_entities(new_entities)

    add_service_sensors()
    entry.async_on_unload(
        async_dispatcher_connect(
            hass, SIGNAL_DEVICE_ADDED, lambda _serial: add_service_sensors()
        )
    )
    entry.async_on_unload(coordinator.async_add_listener(add_service_sensors))

    def factory(spec, coordinator, dev, hub, entry_id):
        return UjinSensor(coordinator, dev, hub, entry_id, spec)

    def meter_factory(spec, coordinator, dev, hub, entry_id):
        dev_class = _resolve_device_class(spec.device_class)
        state_class = (
            _resolve_state_class(spec.state_class)
            if spec.state_class else SensorStateClass.TOTAL_INCREASING
        )
        return UjinMeterSensor(
            coordinator, dev, hub, entry_id, spec,
            device_class=dev_class, state_class=state_class,
        )

    await async_setup_manifest_platforms(
        hass, entry, async_add_entities,
        [("sensors", factory), ("meters", meter_factory)],
    )


class UjinSensor(UjinManifestEntity, SensorEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec)
        self._signal_key = spec.signal

        is_ts = bool(
            getattr(spec, "timestamp", False)
            or (spec.device_class or "").lower() == "timestamp"
        )
        self._is_text_time = bool(is_ts and spec.text)
        self._is_timestamp = bool(is_ts and not spec.text)

        if self._is_timestamp:
            self._attr_device_class = _resolve_device_class(spec.device_class)
            self._attr_state_class = None
        elif self._is_text_time:
            self._attr_device_class = None
            self._attr_state_class = None
        else:
            self._attr_device_class = _resolve_device_class(spec.device_class)
            explicit_sc = _resolve_state_class(spec.state_class)
            if explicit_sc is not None:
                self._attr_state_class = explicit_sc
            elif self._attr_device_class is not None:
                self._attr_state_class = SensorStateClass.MEASUREMENT

        self._attr_native_unit_of_measurement = spec.unit
        self._value_map = spec.value_map
        self._is_text = spec.text

    @property
    def native_value(self) -> str | float | datetime | None:
        raw_val = self._signals.get(self._signal_key)
        if raw_val is None:
            return None

        if self._is_timestamp or self._is_text_time:
            offset = resolve_utc_offset(self._spec, self._signals)
            return sensor_native_value(self._spec, raw_val, offset_minutes=offset)

        if self._is_text:
            return str(raw_val)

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
            if key not in SECRET_KEYS and not key.startswith("_")
        }
        attrs["_model"] = self._dev.get("_model")
        attrs["_transport"] = self._transport
        attrs["_is_online"] = self._dev.get("_is_online")
        return attrs