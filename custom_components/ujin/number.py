"""Number platform for UJIN (manifest numbers)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.number import NumberEntity, NumberMode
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
        hass, entry, async_add_entities, "numbers",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestNumber(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestNumber(UjinManifestEntity, NumberEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)
        self._attr_native_min_value = float(spec.min) if spec.min is not None else 0.0
        self._attr_native_max_value = float(spec.max) if spec.max is not None else 100.0
        self._attr_native_step = float(spec.step) if spec.step is not None else 1.0
        self._attr_mode = NumberMode.SLIDER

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