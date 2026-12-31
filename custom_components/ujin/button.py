"""Button platform for UJIN (manifest buttons)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "buttons",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestButton(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestButton(UjinManifestEntity, ButtonEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)

    async def async_press(self) -> None:
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: 1},
        )