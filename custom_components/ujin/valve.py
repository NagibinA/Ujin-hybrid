"""Valve platform for UJIN (manifest valves)."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.valve import (
    ValveEntity,
    ValveEntityFeature,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform
from .protocol import value_is_on

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "valves",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestValve(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestValve(UjinManifestEntity, ValveEntity):
    _attr_reports_position = False
    _attr_supported_features = ValveEntityFeature.OPEN | ValveEntityFeature.CLOSE

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)
        self._inv_key = spec.inverted_by
        self._alarm_key = spec.alarm_key

    @property
    def _is_inverted(self) -> bool:
        if not self._inv_key:
            return False
        inv = self._signals.get(self._inv_key)
        return value_is_on(inv) if inv is not None else False

    @property
    def is_closed(self) -> bool | None:
        val = self._signals.get(self._signal)
        if val is None:
            return None
        closed = value_is_on(val)
        if self._is_inverted:
            closed = not closed
        return closed

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        attrs = {}
        if self._alarm_key:
            alarm = self._signals.get(self._alarm_key)
            attrs["alarm"] = value_is_on(alarm) if alarm is not None else False
        if self._inv_key:
            attrs["inverted"] = self._is_inverted
        return attrs

    async def async_open_valve(self) -> None:
        if self._alarm_key and value_is_on(self._signals.get(self._alarm_key, 0)):
            _LOGGER.info(
                "UJIN %s: активна тревога протечки — первый тап снимает тревогу",
                self._serial,
            )
            await async_send_device_changes(
                self.hass, self._entry_id, self._serial, {self._alarm_key: 0}
            )
            return
        value = 1 if self._is_inverted else 0
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: value}
        )

    async def async_close_valve(self) -> None:
        value = 0 if self._is_inverted else 1
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: value}
        )