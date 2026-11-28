"""Binary sensor platform for Ujin Smart Home (connectivity and leaks)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, LEAK_KEYS, MOTION_KEYS, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .protocol import value_is_on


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
        new_entities = []
        for dev in coordinator.data or []:
            signals = dev.get("signals", {})
            unique_id = f"{dev['id']}_connectivity"
            if unique_id not in entities:
                ent = UjinConnectivitySensor(coordinator, dev, hub, entry.entry_id)
                entities[unique_id] = ent
                new_entities.append(ent)
            for key in LEAK_KEYS:
                if key not in signals:
                    continue
                unique_id = f"{dev['id']}_{key}_leak"
                if unique_id in entities:
                    continue
                ent = UjinLeakSensor(coordinator, dev, hub, entry.entry_id, key)
                entities[unique_id] = ent
                new_entities.append(ent)
            for key in MOTION_KEYS:
                if key not in signals:
                    continue
                unique_id = f"{dev['id']}_{key}_motion"
                if unique_id in entities:
                    continue
                ent = UjinMotionSensor(coordinator, dev, hub, entry.entry_id, key)
                entities[unique_id] = ent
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


# binary_sensor.py (фрагмент внутри class UjinConnectivitySensor)

class UjinConnectivitySensor(UjinEntity, BinarySensorEntity):
    """Online status: local pushes for local devices, cloud status otherwise."""

    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_name = "Статус"
    _attr_entity_category = EntityCategory.DIAGNOSTIC  # <--- Перенос в диагностику

    @property
    def is_on(self) -> bool:
        return self.available


class UjinLeakSensor(UjinEntity, BinarySensorEntity):
    """Leak detection channel, if the device reports one."""

    _attr_device_class = BinarySensorDeviceClass.MOISTURE
    _attr_name = None

    def __init__(
        self,
        coordinator,
        dev,
        hub,
        entry_id: str,
        signal_key: str,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = signal_key
        self._attr_unique_id = f"{self._dev_id}_{signal_key}_leak"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(self._signal_key, 0))

class UjinMotionSensor(UjinEntity, BinarySensorEntity):
    """Motion detection channel (pir signal), if the device reports one."""

    _attr_device_class = BinarySensorDeviceClass.MOTION
    _attr_name = "Движение"

    def __init__(
        self,
        coordinator,
        dev,
        hub,
        entry_id: str,
        signal_key: str,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = signal_key
        self._attr_unique_id = f"{self._dev_id}_{signal_key}_motion"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(self._signal_key, 0))
        