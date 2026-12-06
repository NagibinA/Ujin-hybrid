"""Binary sensor platform for Ujin Smart Home."""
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

from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs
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
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_device_entities()
        )

    async def _async_add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            unique_id = f"{dev['id']}_connectivity"
            if unique_id not in entities:
                ent = UjinConnectivitySensor(coordinator, dev, hub, entry.entry_id)
                entities[unique_id] = ent
                new_entities.append(ent)

            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "binary_sensors"):
                if spec.unique_id in entities:
                    continue
                dev_class = (
                    getattr(BinarySensorDeviceClass, spec.device_class)
                    if spec.device_class else None
                )
                ent = UjinManifestInput(
                    coordinator, dev, hub, entry.entry_id, spec,
                    device_class=dev_class,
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


class UjinConnectivitySensor(UjinEntity, BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_name = "Статус"
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_connectivity"

    @property
    def is_on(self) -> bool:
        return self.available


class UjinManifestInput(UjinEntity, BinarySensorEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec, device_class=None):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = spec.signal
        self._inv_key = spec.inverted_by
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        if spec.translation_key:
            self._attr_translation_key = spec.translation_key
        if device_class is not None:
            self._attr_device_class = device_class
        if spec.icon:
            self._attr_icon = spec.icon

    def _live_signal(self, key: str) -> Any:
        if self._hub is not None:
            local = self._hub.devices.get(self._serial)
            if local is not None and key in local.signals:
                return local.signals[key]
        return self._signals.get(key)

    @property
    def is_on(self) -> bool | None:
        raw = self._live_signal(self._signal_key)
        if raw is None:
            return None
        return value_is_on(raw)