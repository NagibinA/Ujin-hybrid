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
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform
from .protocol import value_is_on, whole_degree

_LOGGER = logging.getLogger(__name__)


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
    def factory(spec, coordinator, dev, hub, entry_id):
        if not spec.features:
            return None
        return UjinThermostat(coordinator, dev, hub, entry_id, spec)

    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "climate", factory
    )


class UjinThermostat(UjinManifestEntity, ClimateEntity):
    _attr_target_temperature_step = 1

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec)
        self._features = spec.features or {}

        self._target_signal = self._features.get("target", spec.signal)
        self._current_signals = self._features.get("current", [])
        self._current_names = self._features.get("current_names", [])
        self._mode_signal = self._features.get("mode_signal")
        self._mode_map = self._features.get("mode", [])
        self._preset_signal = self._features.get("preset_signal")
        self._preset_map = self._features.get("preset", [])

        supported = 0
        if self._target_signal:
            supported |= ClimateEntityFeature.TARGET_TEMPERATURE
        if self._preset_map:
            supported |= ClimateEntityFeature.PRESET_MODE
        self._attr_supported_features = supported

        hvac_modes: list[HVACMode] = []
        for m in self._mode_map:
            hvac = m.get("hvac")
            if not hvac:
                continue
            try:
                mode = HVACMode(hvac)
            except ValueError:
                continue
            if mode not in hvac_modes:
                hvac_modes.append(mode)
        if not hvac_modes:
            hvac_modes = [HVACMode.OFF]
        self._attr_hvac_modes = hvac_modes

        self._attr_preset_modes = [p["name"] for p in self._preset_map if "name" in p]

        self._attr_native_temperature_unit = UnitOfTemperature.CELSIUS

        # Статические лимиты из features (необязательные)
        min_temp = _as_float(self._features.get("min_temp"))
        max_temp = _as_float(self._features.get("max_temp"))
        step = _as_float(self._features.get("temperature_step"))
        if min_temp is not None:
            self._attr_min_temp = min_temp
        if max_temp is not None:
            self._attr_max_temp = max_temp
        if step is not None:
            self._attr_target_temperature_step = step

        # Сигнальные лимиты (необязательные)
        self._min_temp_signal = self._features.get("min_temp_signal")
        self._max_temp_signal = self._features.get("max_temp_signal")
        self._step_signal = self._features.get("temperature_step_signal")

        # Лимиты по пресетам (необязательные, любое подмножество полей)
        self._preset_limits: dict[str, dict] = {}
        for p in self._preset_map:
            name = p.get("name")
            if not name:
                continue
            lim = {}
            mn = _as_float(p.get("min_temp"))
            mx = _as_float(p.get("max_temp"))
            st = _as_float(p.get("temperature_step"))
            if mn is not None:
                lim["min"] = mn
            if mx is not None:
                lim["max"] = mx
            if st is not None:
                lim["step"] = st
            if lim:
                self._preset_limits[name] = lim

        # Сигнал обратной связи для hvac_action (необязательный)
        self._action_signal = self._features.get("action_signal")
        self._action_on = self._features.get("action_on", "heating")
        self._action_off = self._features.get("action_off", "idle")

    def _current_signal(self) -> str | None:
        preset = self.preset_mode
        if preset and self._preset_map and self._current_signals:
            for idx, p in enumerate(self._preset_map):
                if p.get("name") == preset and idx < len(self._current_signals):
                    return self._current_signals[idx]
        if self._current_signals:
            return self._current_signals[0]
        return None

    def _active_preset_limits(self) -> dict | None:
        preset = self.preset_mode
        if preset:
            return self._preset_limits.get(preset)
        return None

    @property
    def min_temp(self) -> float:
        lim = self._active_preset_limits()
        if lim and "min" in lim:
            mx = self.max_temp
            if mx is None or lim["min"] < mx:
                return lim["min"]
        if self._min_temp_signal:
            val = _as_float(self._signals.get(self._min_temp_signal))
            if val is not None:
                mx = self.max_temp
                if mx is None or val < mx:
                    return val
        return super().min_temp

    @property
    def max_temp(self) -> float:
        lim = self._active_preset_limits()
        if lim and "max" in lim:
            mn = self.min_temp
            if mn is None or lim["max"] > mn:
                return lim["max"]
        if self._max_temp_signal:
            val = _as_float(self._signals.get(self._max_temp_signal))
            if val is not None:
                mn = self.min_temp
                if mn is None or val > mn:
                    return val
        return super().max_temp

    @property
    def target_temperature_step(self) -> float | None:
        lim = self._active_preset_limits()
        if lim and "step" in lim:
            return lim["step"]
        if self._step_signal:
            val = _as_float(self._signals.get(self._step_signal))
            if val is not None and val > 0:
                return val
        return self._attr_target_temperature_step

    @property
    def hvac_mode(self) -> HVACMode | None:
        if not self._mode_signal or not self._mode_map:
            return None
        val = self._signals.get(self._mode_signal)
        if val is None:
            return None
        try:
            int_val = int(val)
        except (TypeError, ValueError):
            return None
        for m in self._mode_map:
            v = m.get("value")
            match = False
            if isinstance(v, list):
                match = int_val in v
            else:
                match = (v == int_val)
            if match:
                hvac = m.get("hvac")
                if hvac:
                    try:
                        return HVACMode(hvac)
                    except ValueError:
                        return None
        return None

    @property
    def preset_mode(self) -> str | None:
        if not self._preset_signal or not self._preset_map:
            return None
        val = self._signals.get(self._preset_signal)
        if val is None:
            return None
        try:
            int_val = int(val)
        except (TypeError, ValueError):
            return None
        for p in self._preset_map:
            if p.get("value") == int_val:
                return p.get("name")
        return None

    @property
    def native_current_temperature(self) -> float | None:
        signal = self._current_signal()
        if not signal:
            return None
        return _as_float(self._signals.get(signal))

    @property
    def native_target_temperature(self) -> float | None:
        return _as_float(self._signals.get(self._target_signal))

    @property
    def hvac_action(self) -> HVACAction | None:
        if self.hvac_mode == HVACMode.OFF:
            return HVACAction.OFF
        if self._action_signal:
            relay = self._signals.get(self._action_signal)
            if relay is None:
                return None
            try:
                on_action = HVACAction(self._action_on)
            except ValueError:
                on_action = HVACAction.HEATING
            try:
                off_action = HVACAction(self._action_off)
            except ValueError:
                off_action = HVACAction.IDLE
            return on_action if value_is_on(relay) else off_action
        # Сигнала обратной связи нет — оцениваем по разнице температур
        current = self.native_current_temperature
        target = self.native_target_temperature
        if current is None or target is None:
            return None
        return HVACAction.HEATING if current < target - 0.3 else HVACAction.IDLE

    async def async_set_temperature(self, **kwargs: Any) -> None:
        temperature = kwargs.get(ATTR_TEMPERATURE)
        if temperature is None:
            return
        target = whole_degree(temperature)
        if target is None:
            raise HomeAssistantError(f"Invalid target temperature: {temperature!r}")
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {self._target_signal: target}
        )

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        if not self._mode_signal or not self._mode_map:
            raise HomeAssistantError("HVAC mode not supported")

        current_val = _as_int(self._signals.get(self._mode_signal))

        for m in self._mode_map:
            if m.get("hvac") != hvac_mode.value:
                continue
            v = m.get("value")
            if isinstance(v, list):
                if current_val is not None and current_val in v:
                    return
                v = v[0] if v else None
            if v is None:
                raise HomeAssistantError(f"HVAC mode {hvac_mode} has no value")
            await async_send_device_changes(
                self.hass, self._entry_id, self._serial,
                {self._mode_signal: v}
            )
            return

        raise HomeAssistantError(f"HVAC mode {hvac_mode} not supported")

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        if not self._preset_signal or not self._preset_map:
            raise HomeAssistantError("Preset mode not supported")
        for p in self._preset_map:
            if p.get("name") == preset_mode:
                await async_send_device_changes(
                    self.hass, self._entry_id, self._serial,
                    {self._preset_signal: p.get("value")}
                )
                return
        raise HomeAssistantError(f"Preset {preset_mode} not supported")