"""Climate entities for UJIN thermostats (local and cloud)."""
from __future__ import annotations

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
from .const import (
    AIR_TEMPERATURE_KEY,
    DEFAULT_TARGET_TEMPERATURE_KEY,
    DOMAIN,
    FLOOR_TEMPERATURE_KEY,
    HEAT_RELAY_KEYS,
    RELE_T_KEY,
    SIGNAL_DEVICE_ADDED,
    TARGET_MAX_KEYS,
    TARGET_MIN_KEYS,
    TARGET_TEMPERATURE_KEYS,
    TREG_ERR_KEY,
    THERMOSTAT_MODEL_MARKERS,
    TREG_TYPE_KEY,
    WRITABLE_TARGET_TEMPERATURE_KEYS,
)
from .entity import UjinEntity
from .protocol import value_is_on, whole_degree

PRESET_AIR = "air"
PRESET_FLOOR = "floor"


def _is_thermostat(model: str) -> bool:
    lower = (model or "").lower()
    return any(marker in lower for marker in THERMOSTAT_MODEL_MARKERS)


def _has_thermostat_signals(signals: dict[str, Any]) -> bool:
    keys = {key.lower() for key in signals}
    has_target = bool(keys & set(TARGET_TEMPERATURE_KEYS))
    has_regulator = bool(keys & {TREG_TYPE_KEY, TREG_ERR_KEY, RELE_T_KEY})
    return has_target and has_regulator


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number and number not in (float("inf"), float("-inf")) else None


def _find_key(signals: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    for key in keys:
        if key in signals:
            return key
    normalized = {str(k).lower(): k for k in signals}
    for key in keys:
        if key in normalized:
            return normalized[key]
    return None


def _as_int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _treg_type(signals: dict[str, Any]) -> int | None:
    return _as_int(signals.get(TREG_TYPE_KEY))


def _target_bounds(signals: dict[str, Any]) -> tuple[float | None, float | None]:
    tmn = _as_float(signals.get(TARGET_MIN_KEYS[0])) if TARGET_MIN_KEYS[0] in signals else None
    tmx = _as_float(signals.get(TARGET_MAX_KEYS[0])) if TARGET_MAX_KEYS[0] in signals else None
    return tmn, tmx


async def async_set_setpoint(
    hass: HomeAssistant, entry_id: str, dev: dict[str, Any], temperature: Any
) -> None:
    signals = dev.get("signals", {})
    signal_name = _find_key(signals, WRITABLE_TARGET_TEMPERATURE_KEYS)
    if signal_name is None:
        signal_name = DEFAULT_TARGET_TEMPERATURE_KEY
    tmn, tmx = _target_bounds(signals)
    target = whole_degree(temperature, tmn, tmx)
    if target is None:
        raise HomeAssistantError(f"Invalid target temperature: {temperature!r}")
    await async_send_device_changes(hass, entry_id, int(dev["id"]), {signal_name: target})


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
            unique_id = f"{dev['id']}_climate"
            if unique_id in entities:
                continue
            model = dev.get("_model") or ""
            if is_dimmer_shim(model):
                continue
            if not (_is_thermostat(model) or _has_thermostat_signals(dev.get("signals", {}))):
                continue
            ent = UjinThermostat(coordinator, dev, hub, entry.entry_id)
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


class _ModelShim:
    def __init__(self, model: str) -> None:
        self.model = model


def is_dimmer_shim(model: str) -> bool:
    from .helpers import is_dimmer
    try:
        return bool(is_dimmer(_ModelShim(model)))
    except Exception:  # noqa: BLE001
        return False


class UjinThermostat(UjinEntity, ClimateEntity):
    _attr_hvac_modes = [HVACMode.OFF, HVACMode.HEAT]
    _attr_preset_modes = [PRESET_AIR, PRESET_FLOOR]
    _attr_supported_features = (
        ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.PRESET_MODE
    )
    _attr_native_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_target_temperature_step = 1
    _attr_name = None
    entity_kind = "climate"

    @property
    def min_temp(self) -> float:
        tmn, _ = _target_bounds(self._signals)
        return tmn if tmn is not None else 9.0

    @property
    def max_temp(self) -> float:
        _, tmx = _target_bounds(self._signals)
        return tmx if tmx is not None else 50.0

    @property
    def hvac_mode(self) -> HVACMode:
        return HVACMode.OFF if _treg_type(self._signals) == 0 else HVACMode.HEAT

    @property
    def preset_mode(self) -> str | None:
        return {1: PRESET_AIR, 2: PRESET_FLOOR}.get(_treg_type(self._signals))

    @property
    def native_current_temperature(self) -> float | None:
        mode = _treg_type(self._signals)
        if mode == 2:
            return _as_float(self._signals.get(FLOOR_TEMPERATURE_KEY))
        if mode == 1:
            return _as_float(self._signals.get(AIR_TEMPERATURE_KEY))
        return None

    @property
    def native_target_temperature(self) -> float | None:
        key = _find_key(self._signals, TARGET_TEMPERATURE_KEYS)
        return _as_float(self._signals.get(key)) if key else None

    @property
    def hvac_action(self) -> HVACAction | None:
        if self.hvac_mode == HVACMode.OFF:
            return HVACAction.OFF
        relay = self._signals.get(RELE_T_KEY)
        if relay is not None:
            return HVACAction.HEATING if value_is_on(relay) else HVACAction.IDLE
        relay_key = _find_key(self._signals, HEAT_RELAY_KEYS)
        if relay_key is not None:
            return (
                HVACAction.HEATING
                if value_is_on(self._signals.get(relay_key))
                else HVACAction.IDLE
            )
        return None

    async def async_set_temperature(self, **kwargs: Any) -> None:
        temperature = kwargs.get(ATTR_TEMPERATURE)
        if temperature is None:
            return
        await async_set_setpoint(self.hass, self._entry_id, self._dev, temperature)

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        if hvac_mode == HVACMode.OFF:
            await async_send_device_changes(
                self.hass, self._entry_id, self._serial, {TREG_TYPE_KEY: 0}
            )
            return
        current = _treg_type(self._signals)
        target = current if current in (1, 2) else 1
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {TREG_TYPE_KEY: target}
        )

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        value = {PRESET_AIR: 1, PRESET_FLOOR: 2}.get(preset_mode)
        if value is None:
            return
        await async_send_device_changes(
            self.hass, self._entry_id, self._serial, {TREG_TYPE_KEY: value}
        )