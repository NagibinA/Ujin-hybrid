"""Light platform for UJIN dimmers (local and cloud)."""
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

DIMMER_BRIGHTNESS_KEYS = ("br", "br1", "br2")


def _to_int(value: Any) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return 0


def _light_channels(dev: dict[str, Any]) -> list[tuple[str, str | None]]:
    """Brightness channels: cloud brightness controls plus local dimmer keys."""
    channels: dict[str, str | None] = {}
    for entry in dev.get("entries", []):
        controls = entry.get("controls") or []
        if controls and controls[0].get("type") == "brightness":
            channels[entry["signal"]] = entry.get("name")
    if dev.get("_transport") == "local":
        signals = dev.get("signals", {})
        if any(key in signals for key in DIMMER_BRIGHTNESS_KEYS):
            for key in DIMMER_BRIGHTNESS_KEYS:
                if key in signals:
                    channels.setdefault(key, None)
    return list(channels.items())


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator = data["coordinator"]
    hub = data.get("hub")
    entities: dict[str, UjinDimmerLight] = {}

    @callback
    def add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            for signal, channel_name in _light_channels(dev):
                unique_id = f"{dev['id']}_{signal}_light"
                if unique_id in entities:
                    continue
                ent = UjinDimmerLight(
                    coordinator, dev, hub, entry.entry_id, signal, channel_name
                )
                entities[unique_id] = ent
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
    """One dimmer channel. Brightness is stored by the device, 0-100 scale."""

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
        signal: str,
        channel_name: str | None,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = signal
        self._attr_unique_id = f"{self._dev_id}_{signal}_light"
        self._attr_name = channel_name or f"Light {signal}"

    @property
    def supported_color_modes(self) -> set[ColorMode]:
        signals = self._signals
        if all(key in signals for key in ("r", "g", "b")):
            return {ColorMode.RGB}
        return {ColorMode.BRIGHTNESS}

    @property
    def is_on(self) -> bool:
        return _to_int(self._signals.get(self._signal, 0)) > 0

    @property
    def brightness(self) -> int | None:
        value = _to_int(self._signals.get(self._signal, 0))
        if value <= 0:
            return 0
        return max(1, min(255, round(value * 2.55)))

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
            changes[self._signal] = max(1, round(kwargs[ATTR_BRIGHTNESS] / 2.55))
        else:
            current = _to_int(self._signals.get(self._signal, 0))
            changes[self._signal] = current if current > 0 else 100
        rgb = kwargs.get(ATTR_RGB_COLOR)
        if rgb and self.supported_color_modes == {ColorMode.RGB}:
            changes.update({"r": rgb[0], "g": rgb[1], "b": rgb[2]})
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, changes
        )

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 0}
        )
