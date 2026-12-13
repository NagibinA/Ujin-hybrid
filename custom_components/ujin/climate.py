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
                if not spec.features:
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
    _attr_target_temperature_step = 1
    _attr_name = None

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._attr_unique_id = spec.unique_id
        self._is_cloud = spec.cloud
        self._features = spec.features or {}

        # --- Сигналы из features ---
        self._target_signal = self._features.get("target", spec.signal)
        self._current_signals = self._features.get("current", [])
        self._current_names = self._features.get("current_names", [])
        self._mode_signal = self._features.get("mode_signal")
        self._mode_map = self._features.get("mode", [])
        self._preset_signal = self._features.get("preset_signal")
        self._preset_map = self._features.get("preset", [])

        # --- Поддерживаемые функции ---
        supported = 0
        if self._target_signal:
            supported |= ClimateEntityFeature.TARGET_TEMPERATURE
        if self._preset_map:
            supported |= ClimateEntityFeature.PRESET_MODE
        self._attr_supported_features = supported

        # --- Режимы HVAC (уникальные) ---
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
        self._attr_hvac_modes = hvac_modes

        # --- Пресеты ---
        self._attr_preset_modes = [p["name"] for p in self._preset_map if "name" in p]

        self._attr_native_temperature_unit = UnitOfTemperature.CELSIUS

        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key

    def _current_signal(self) -> str | None:
        """Выбирает сигнал для текущей температуры (по пресету)."""
        preset = self.preset_mode
        if preset and self._preset_map and self._current_signals:
            for idx, p in enumerate(self._preset_map):
                if p.get("name") == preset and idx < len(self._current_signals):
                    return self._current_signals[idx]
        if self._current_signals:
            return self._current_signals[0]
        return None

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
        relay = self._signals.get("rele-t")
        if relay is not None:
            return HVACAction.HEATING if value_is_on(relay) else HVACAction.IDLE
        return None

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
                # Если текущее значение уже входит в список — оставляем его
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