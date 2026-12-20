"""Light platform for UJIN dimmers (manifest only)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.light import (
    ATTR_BRIGHTNESS,
    ATTR_RGB_COLOR,
    ColorMode,
    LightEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform


def _to_int(value: Any) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "lights",
        lambda spec, coordinator, dev, hub, entry_id: UjinDimmerLight(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinDimmerLight(UjinManifestEntity, LightEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=f"Light {spec.signal}")
        self._max_key = spec.brightness_max_key

    @property
    def _is_dimming_enabled(self) -> bool:
        if self._signal == "lamp_a1":
            reg_key = "reg-dmx-a1"
        elif self._signal == "lamp_a2":
            reg_key = "reg-dmx-a2"
        else:
            return True
        val = self._signals.get(reg_key)
        if val is None:
            return True
        return _to_int(val) > 0

    @property
    def _max_value(self) -> int:
        if self._max_key:
            val = _to_int(self._signals.get(self._max_key))
            if val > 0:
                return val
        return 100

    @property
    def supported_color_modes(self) -> set[ColorMode]:
        if not self._is_dimming_enabled:
            return {ColorMode.ONOFF}
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return {ColorMode.RGB}
        return {ColorMode.BRIGHTNESS}

    @property
    def color_mode(self) -> ColorMode:
        if not self._is_dimming_enabled:
            return ColorMode.ONOFF
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return ColorMode.RGB
        return ColorMode.BRIGHTNESS

    @property
    def is_on(self) -> bool:
        return _to_int(self._signals.get(self._signal, 0)) > 0

    @property
    def brightness(self) -> int | None:
        if not self._is_dimming_enabled:
            return None
        value = _to_int(self._signals.get(self._signal, 0))
        if value <= 0:
            return 0
        return max(1, min(255, round((value / self._max_value) * 255)))

    @property
    def rgb_color(self) -> tuple[int, int, int] | None:
        if not self._is_dimming_enabled:
            return None
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return (
                _to_int(signals.get("r")),
                _to_int(signals.get("g")),
                _to_int(signals.get("b")),
            )
        return None

    async def async_turn_on(self, **kwargs: Any) -> None:
        changes: dict[str, Any] = {}
        if kwargs.get(ATTR_BRIGHTNESS) is not None and self._is_dimming_enabled:
            br = kwargs[ATTR_BRIGHTNESS]
            changes[self._signal] = max(1, round((br / 255) * self._max_value))
        else:
            current = _to_int(self._signals.get(self._signal, 0))
            changes[self._signal] = current if current > 0 else self._max_value
        rgb = kwargs.get(ATTR_RGB_COLOR)
        if rgb and self._is_dimming_enabled and ColorMode.RGB in self.supported_color_modes:
            changes.update({"r": rgb[0], "g": rgb[1], "b": rgb[2]})
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, changes
        )

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 0}
        )