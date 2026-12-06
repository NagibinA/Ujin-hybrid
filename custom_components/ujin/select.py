"""Select platform for UJIN (manifest selects)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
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

            for spec in manifest_specs(dev, "selects"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinManifestSelect(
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


class UjinManifestSelect(UjinEntity, SelectEntity):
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

        self._options_map: dict[int, str] = {}
        self._reverse_map: dict[str, int] = {}
        
        options_data = spec.options or []
        if isinstance(options_data, list):
            for opt in options_data:
                if isinstance(opt, dict) and "value" in opt and "label" in opt:
                    try:
                        val = int(opt["value"])
                    except (ValueError, TypeError):
                        continue
                    self._options_map[val] = str(opt["label"])
                    self._reverse_map[str(opt["label"])] = val

        self._attr_options = list(self._reverse_map.keys())
        
        if spec.icon:
            self._attr_icon = spec.icon
            
        if spec.category == "config":
            self._attr_entity_category = EntityCategory.CONFIG
        elif spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def current_option(self) -> str | None:
        val = self._signals.get(self._signal)
        if val is None:
            return None
        try:
            int_val = int(val)
        except (ValueError, TypeError):
            return str(val)
        
        return self._options_map.get(int_val)

    async def async_select_option(self, option: str) -> None:
        val = self._reverse_map.get(option)
        if val is None:
            return
            
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: val},
        )