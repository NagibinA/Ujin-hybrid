"""Switch platform for Ujin Smart Home."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform
from .protocol import value_is_on


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "switches",
        lambda spec, coordinator, dev, hub, entry_id: UjinSwitch(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinSwitch(UjinManifestEntity, SwitchEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(self._signal, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 0})