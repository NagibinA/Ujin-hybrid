"""Number platform for UJIN: display brightness control."""
from __future__ import annotations

from typing import Any

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DISPLAY_BRIGHTNESS_KEY, DOMAIN, SIGNAL_DEVICE_ADDED

from .entity import UjinEntity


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
        new_entities = []
        for dev in coordinator.data or []:
            signals = dev.get("signals", {})
            if DISPLAY_BRIGHTNESS_KEY in signals:
                unique_id = f"{dev['id']}_br_lcd"
                if unique_id not in entities:
                    ent = UjinDisplayBrightnessNumber(
                        coordinator, dev, hub, entry.entry_id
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


class UjinDisplayBrightnessNumber(UjinEntity, NumberEntity):
    """Display backlight brightness (br-lcd), 0-100%."""

    entity_kind = "brightness"

    _attr_native_min_value = 0
    _attr_native_max_value = 100
    _attr_native_step = 1
    _attr_mode = NumberMode.SLIDER
    _attr_name = "Яркость дисплея"
    _attr_icon = "mdi:brightness-6"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_br_lcd"

    @property
    def native_value(self) -> float | None:
        try:
            return float(self._signals.get(DISPLAY_BRIGHTNESS_KEY))
        except (TypeError, ValueError):
            return None

    async def async_set_native_value(self, value: float) -> None:
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {DISPLAY_BRIGHTNESS_KEY: int(round(value))},
        )
