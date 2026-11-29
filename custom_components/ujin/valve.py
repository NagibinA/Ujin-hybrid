"""Valve platform for UJIN (open/close channels)."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.valve import (
    ValveEntity,
    ValveEntityFeature,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import (
    DOMAIN,
    SIGNAL_DEVICE_ADDED,
    VALVE_KEYS,
    LEAK_CONTROLLER_MODEL,
    LEAK_VALVE_KEY,
    LEAK_ALARM_KEY,
)
from .entity import UjinEntity
from .protocol import value_is_on

_LOGGER = logging.getLogger(__name__)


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
            model = (dev.get("_model") or "").lower()

            for key in VALVE_KEYS:
                if key in signals:
                    unique_id = f"{dev['id']}_{key}_valve"
                    if unique_id not in entities:
                        ent = UjinValve(coordinator, dev, hub, entry.entry_id, key)
                        entities[unique_id] = ent
                        new_entities.append(ent)

            if LEAK_CONTROLLER_MODEL in model or LEAK_VALVE_KEY in signals:
                unique_id = f"{dev['id']}_leak_valve"
                if unique_id not in entities:
                    ent = UjinLeakValve(coordinator, dev, hub, entry.entry_id)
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
    _attr_reports_position = False

    def __init__(self, coordinator, dev, hub, entry_id, signal):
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
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 1})

    async def async_close_valve(self) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 0})


class UjinLeakValve(UjinEntity, ValveEntity):
    _attr_reports_position = False
    _attr_name = "Кран воды"
    _attr_icon = "mdi:water-pump"
    _attr_supported_features = ValveEntityFeature.OPEN | ValveEntityFeature.CLOSE

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_leak_valve"

    @property
    def is_closed(self) -> bool | None:
        val = self._signals.get(LEAK_VALVE_KEY)
        if val is None:
            return None
        return value_is_on(val)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        alarm = self._signals.get(LEAK_ALARM_KEY)
        return {"alarm": value_is_on(alarm) if alarm is not None else False}

    async def async_open_valve(self) -> None:
        if value_is_on(self._signals.get(LEAK_ALARM_KEY, 0)):
            # Двухшаговая логика, как на кнопках самого контроллера:
            # первое «нажатие» снимает тревогу и не трогает кран.
            # Контроллер при alarm=1 открытие игнорирует аппаратно, поэтому
            # слать rele-w: 0 сейчас бессмысленно и небезопасно.
            _LOGGER.info(
                "UJIN %s: активна тревога протечки — первый тап снимает тревогу, "
                "повторный тап откроет кран",
                self._serial,
            )
            await async_send_device_changes(
                self.hass, self._entry_id, self._serial, {LEAK_ALARM_KEY: 0}
            )
            return
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {LEAK_VALVE_KEY: 0}
        )

    async def async_close_valve(self) -> None:
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {LEAK_VALVE_KEY: 1}
        )
