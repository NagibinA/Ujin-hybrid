"""Valve platform for UJIN (manifest valves)."""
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
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs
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
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_device_entities()
        )

    async def _async_add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "valves"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinManifestValve(coordinator, dev, hub, entry.entry_id, spec)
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


class UjinManifestValve(UjinEntity, ValveEntity):
    """Valve из манифеста.
    
    Если в манифесте указан alarm_key (например, "alarm" для zld-m1),
    при открытии сначала снимаем тревогу.
    """

    _attr_reports_position = False
    _attr_supported_features = ValveEntityFeature.OPEN | ValveEntityFeature.CLOSE

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._alarm_key = spec.alarm_key
        self._attr_unique_id = spec.unique_id
        
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        else:
            self._attr_name = spec.signal
            
        if spec.icon:
            self._attr_icon = spec.icon

    @property
    def is_closed(self) -> bool | None:
        val = self._signals.get(self._signal)
        if val is None:
            return None
        # Для zld-m1 значение 1 = кран закрыт, 0 = открыт.
        return value_is_on(val)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        if not self._alarm_key:
            return {}
        alarm = self._signals.get(self._alarm_key)
        return {"alarm": value_is_on(alarm) if alarm is not None else False}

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
        # Открыть кран — шлем 0
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 0}
        )

    async def async_close_valve(self) -> None:
        # Закрыть кран — шлем 1
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: 1}
        )