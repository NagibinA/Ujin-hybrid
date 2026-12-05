"""Number platform for UJIN (manifest numbers)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs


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
            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "numbers"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinManifestNumber(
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


class UjinManifestNumber(UjinEntity, NumberEntity):
    """Number из манифеста (min/max/step из описания)."""

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._attr_unique_id = spec.unique_id
        
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        else:
            self._attr_name = spec.signal
            
        self._attr_native_min_value = float(spec.min) if spec.min is not None else 0.0
        self._attr_native_max_value = float(spec.max) if spec.max is not None else 100.0
        self._attr_native_step = float(spec.step) if spec.step is not None else 1.0
        self._attr_mode = NumberMode.SLIDER
        
        if spec.icon:
            self._attr_icon = spec.icon
            
        if spec.category == "config":
            self._attr_entity_category = EntityCategory.CONFIG
        elif spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def native_value(self) -> float | None:
        try:
            return float(self._signals.get(self._signal))
        except (TypeError, ValueError):
            return None

    async def async_set_native_value(self, value: float) -> None:
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: int(round(value))},
        )