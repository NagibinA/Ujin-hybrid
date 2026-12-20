"""Общий хелпер для платформ, работающих через манифест."""
from __future__ import annotations

from typing import Any, Callable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .manifest_entities import is_known_model, manifest_specs


async def async_setup_manifest_platforms(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
    sections: list[tuple[str, Callable[[Any, Any, Any, Any, str], Any]]],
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
            for section, factory in sections:
                for spec in manifest_specs(dev, section):
                    if spec.unique_id in entities:
                        continue
                    ent = factory(spec, coordinator, dev, hub, entry.entry_id)
                    if ent is None:
                        continue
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


async def async_setup_manifest_platform(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
    section: str,
    factory: Callable[[Any, Any, Any, Any, str], Any],
) -> None:
    await async_setup_manifest_platforms(
        hass, entry, async_add_entities, [(section, factory)]
    )