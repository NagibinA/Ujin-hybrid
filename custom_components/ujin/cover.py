"""Cover platform for UJIN (manifest covers)."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.cover import (
    ATTR_POSITION,
    CoverDeviceClass,
    CoverEntity,
    CoverEntityFeature,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform
from .protocol import value_is_on

_LOGGER = logging.getLogger(__name__)


def _to_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _resolve_cover_device_class(name: str | None) -> CoverDeviceClass | None:
    if not name:
        return None
    val = str(name).strip().lower()
    if not val:
        return None
    for member in CoverDeviceClass:
        if member.value == val:
            return member
    return None


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "covers",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestCover(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestCover(UjinManifestEntity, CoverEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)
        self._inv_key = spec.inverted_by
        self._pos_signal = spec.position_signal
        self._pos_max = _to_float(spec.position_max)
        self._tilt_signal = spec.tilt_signal
        self._tilt_max = _to_float(spec.tilt_max)

        features = CoverEntityFeature.OPEN | CoverEntityFeature.CLOSE
        if self._pos_signal:
            features |= CoverEntityFeature.SET_POSITION
        if self._tilt_signal:
            features |= (
                CoverEntityFeature.OPEN_TILT
                | CoverEntityFeature.CLOSE_TILT
                | CoverEntityFeature.SET_TILT_POSITION
            )
        self._attr_supported_features = features

        dc = _resolve_cover_device_class(spec.device_class)
        if dc is not None:
            self._attr_device_class = dc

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
        closed = not value_is_on(val)
        if self._is_inverted:
            closed = not closed
        return closed

    @property
    def current_cover_position(self) -> int | None:
        if not self._pos_signal:
            return None
        val = _to_float(self._signals.get(self._pos_signal))
        if val is None:
            return None
        max_val = self._pos_max if self._pos_max and self._pos_max > 0 else 100.0
        pct = round((val / max_val) * 100)
        if self._is_inverted:
            pct = 100 - pct
        return max(0, min(100, pct))

    @property
    def current_cover_tilt_position(self) -> int | None:
        if not self._tilt_signal:
            return None
        val = _to_float(self._signals.get(self._tilt_signal))
        if val is None:
            return None
        max_val = self._tilt_max if self._tilt_max and self._tilt_max > 0 else 100.0
        pct = round((val / max_val) * 100)
        return max(0, min(100, pct))

    async def async_open_cover(self, **kwargs: Any) -> None:
        value = 0 if self._is_inverted else 1
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: value}
        )

    async def async_close_cover(self, **kwargs: Any) -> None:
        value = 1 if self._is_inverted else 0
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: value}
        )

    async def async_set_cover_position(self, **kwargs: Any) -> None:
        if not self._pos_signal:
            return
        position = kwargs.get(ATTR_POSITION)
        if position is None:
            return
        pct = max(0, min(100, int(round(float(position)))))
        if self._is_inverted:
            pct = 100 - pct
        max_val = self._pos_max if self._pos_max and self._pos_max > 0 else 100.0
        raw = round((pct / 100.0) * max_val)
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._pos_signal: raw}
        )

    async def async_open_cover_tilt(self, **kwargs: Any) -> None:
        if not self._tilt_signal:
            return
        max_val = self._tilt_max if self._tilt_max and self._tilt_max > 0 else 100.0
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._tilt_signal: round(max_val)}
        )

    async def async_close_cover_tilt(self, **kwargs: Any) -> None:
        if not self._tilt_signal:
            return
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._tilt_signal: 0}
        )

    async def async_set_cover_tilt_position(self, **kwargs: Any) -> None:
        if not self._tilt_signal:
            return
        position = kwargs.get(ATTR_POSITION)
        if position is None:
            return
        pct = max(0, min(100, int(round(float(position)))))
        max_val = self._tilt_max if self._tilt_max and self._tilt_max > 0 else 100.0
        raw = round((pct / 100.0) * max_val)
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._tilt_signal: raw}
        )