"""Climate platform for UJIN thermostats (manifest climate)."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.climate import (
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_TEMPERATURE, UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs
from .protocol import value_is_on, whole_degree

_LOGGER = logging.getLogger(__name__)

PRESET_AIR = "air"
PRESET_FLOOR = "floor"


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _as_int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator = data["coordinator"]
    hub = data.get("hub")
    entities: dict[str, UjinThermostat] = {}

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

            for spec in manifest_specs(dev, "climate"):
                if spec.unique_id in entities:
                    continue
                ent = UjinThermostat(coordinator, dev, hub, entry.entry_id, spec)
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


class UjinThermostat(UjinEntity, ClimateEntity):
    _attr_hvac_modes = [HVACMode.OFF, HVACMode.HEAT]
    _attr_preset_modes = [PRESET_AIR, PRESET_FLOOR]
    _attr_supported_features = (
        ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.PRESET_MODE
    )
    _attr_native_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_target_temperature_step = 1
    _attr_name = None

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key

    def _treg_type(self) -> int | None:
        return _as_int(self._signals.get("treg-type"))

    def _target_bounds(self) -> tuple[float | None, float | None]:
        tmn = _as_float(self._signals.get("tmn2"))
        tmx = _as_float(self._signals.get("tmxs2"))
        return tmn, tmx

    @property
    def min_temp(self) -> float:
        tmn, _ = self._target_bounds()
        return tmn if tmn is not None else 9.0

    @property
    def max_temp(self) -> float:
        _, tmx = self._target_bounds()
        return tmx if tmx is not None else 50.0

    @property
    def hvac_mode(self) -> HVACMode:
        return HVACMode.OFF if self._treg_type() == 0 else HVACMode.HEAT

    @property
    def preset_mode(self) -> str | None:
        return {1: PRESET_AIR, 2: PRESET_FLOOR}.get(self._treg_type())

    @property
    def native_current_temperature(self) -> float | None:
        mode = self._treg_type()
        if mode == 2:
            return _as_float(self._signals.get("term-sex"))
        if mode == 1:
            return _as_float(self._signals.get("term"))
        return None

    @property
    def native_target_temperature(self) -> float | None:
        return _as_float(self._signals.get(self._signal))

    @property
    def hvac_action(self) -> HVACAction | None:
        if self.hvac_mode == HVACMode.OFF:
            return HVACAction.OFF
        relay = self._signals.get("rele-t")
        if relay is not None:
            return HVACAction.HEATING if value_is_on(relay) else HVACAction.IDLE
        return None

    async def async_set_temperature(self, **kwargs: Any) -> None:
        temperature = kwargs.get(ATTR_TEMPERATURE)
        if temperature is None:
            return
        tmn, tmx = self._target_bounds()
        target = whole_degree(temperature, tmn, tmx)
        if target is None:
            raise HomeAssistantError(f"Invalid target temperature: {temperature!r}")
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._signal: target}
        )

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        if hvac_mode == HVACMode.OFF:
            await async_send_device_changes(
                self.hass, self._entry_id, self._serial, {"treg-type": 0}
            )
            return
        current = self._treg_type()
        target = current if current in (1, 2) else 1
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {"treg-type": target}
        )

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        value = {PRESET_AIR: 1, PRESET_FLOOR: 2}.get(preset_mode)
        if value is None:
            return
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {"treg-type": value}
        )