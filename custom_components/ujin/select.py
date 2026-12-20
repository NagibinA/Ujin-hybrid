"""Select platform for UJIN (manifest selects)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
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
        hass, entry, async_add_entities, "selects",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestSelect(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestSelect(UjinManifestEntity, SelectEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)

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