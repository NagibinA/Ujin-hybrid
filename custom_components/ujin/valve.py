"""Valve platform for UJIN (open/close channels)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.valve import ValveEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED, VALVE_KEYS
from .entity import UjinEntity
from .protocol import value_is_on


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator = data["coordinator"]
    hub = data.get("hub")
    entities: dict[str, UjinValve] = {}

    @callback
    def add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            signals = dev.get("signals", {})
            for key in VALVE_KEYS:
                if key not in signals:
                    continue
                unique_id = f"{dev['id']}_{key}_valve"
                if unique_id in entities:
                    continue
                ent = UjinValve(coordinator, dev, hub, entry.entry_id, key)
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


class UjinValve(UjinEntity, ValveEntity):
    """One valve channel; 1 = open, 0 = closed, state confirmed by push."""

    _attr_reports_position = False

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
        signal: str,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = signal
        self._attr_unique_id = f"{self._dev_id}_{signal}_valve"
        self._attr_name = f"Valve {signal}"

    @property
    def is_closed(self) -> bool | None:
        value = self._signals.get(self._signal)
        if value is None:
            return None
        return not value_is_on(value)

    async def async_open_valve(self) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 1}
        )

    async def async_close_valve(self) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 0}
        )
