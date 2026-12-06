"""Switch platform for Ujin Smart Home."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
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
            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "switches"):
                if spec.unique_id in entities:
                    continue
                category = (
                    EntityCategory.CONFIG
                    if spec.category == "config"
                    else (EntityCategory.DIAGNOSTIC if spec.category == "diagnostic" else None)
                )
                ent = UjinSwitch(
                    coordinator, dev, hub, entry.entry_id, spec.signal,
                    unique_id=spec.unique_id,
                    name=spec.name,
                    translation_key=spec.translation_key if not spec.name else None,
                    category=category,
                    icon=spec.icon,
                    cloud=spec.cloud,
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


class UjinSwitch(UjinEntity, SwitchEntity):
    def __init__(self, coordinator, dev, hub, entry_id, signal, unique_id=None,
                 channel_name=None, name=None, translation_key=None,
                 category=None, icon=None, cloud=True):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = signal
        self._attr_unique_id = unique_id or f"{self._dev_id}_{signal.replace('-', '_')}"
        self._is_cloud = cloud
        if name:
            self._attr_name = name
        elif channel_name:
            self._attr_name = channel_name
        elif translation_key:
            self._attr_translation_key = translation_key
        else:
            self._attr_name = signal
        if category is not None:
            self._attr_entity_category = category
        if icon:
            self._attr_icon = icon

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(self._signal, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 0})