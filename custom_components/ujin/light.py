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
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs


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

            for spec in manifest_specs(dev, "lights"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinDimmerLight(
                    coordinator, dev, hub, entry.entry_id, spec,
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


class UjinDimmerLight(UjinEntity, LightEntity):
    """Один канал диммера (lamp_a1 / lamp_a2)."""

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
        spec: Any,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._max_key = spec.brightness_max_key
        
        self._attr_unique_id = spec.unique_id
        
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        else:
            self._attr_name = f"Light {self._signal}"
            
        if spec.icon:
            self._attr_icon = spec.icon

    @property
    def _max_value(self) -> int:
        """Максимальное значение яркости (обычно 100)."""
        if self._max_key:
            val = _to_int(self._signals.get(self._max_key))
            if val > 0:
                return val
        return 100

    @property
    def supported_color_modes(self) -> set[ColorMode]:
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return {ColorMode.RGB}
        return {ColorMode.BRIGHTNESS}

    @property
    def color_mode(self) -> ColorMode:
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return ColorMode.RGB
        return ColorMode.BRIGHTNESS

    @property
    def is_on(self) -> bool:
        return _to_int(self._signals.get(self._signal, 0)) > 0

    @property
    def brightness(self) -> int | None:
        value = _to_int(self._signals.get(self._signal, 0))
        if value <= 0:
            return 0
        return max(1, min(255, round((value / self._max_value) * 255)))

    @property
    def rgb_color(self) -> tuple[int, int, int] | None:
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
        if kwargs.get(ATTR_BRIGHTNESS) is not None:
            br = kwargs[ATTR_BRIGHTNESS]
            changes[self._signal] = max(1, round((br / 255) * self._max_value))
        else:
            current = _to_int(self._signals.get(self._signal, 0))
            changes[self._signal] = current if current > 0 else self._max_value
            
        rgb = kwargs.get(ATTR_RGB_COLOR)
        if rgb and ColorMode.RGB in self.supported_color_modes:
            changes.update({"r": rgb[0], "g": rgb[1], "b": rgb[2]})
            
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, changes
        )

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 0}
        )