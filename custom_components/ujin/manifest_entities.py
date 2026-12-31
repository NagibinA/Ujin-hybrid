# manifest_entities.py
"""Сборка сущностей из ujin_device_manifest.json (механизм 4.3.0)."""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant

from .manifest_time import (
    resolve_utc_offset,
    sensor_native_value,
    timestamp_to_iso,
)

_LOGGER = logging.getLogger(__name__)

_MANIFEST_FILE = "ujin_device_manifest.json"

_MERGE_SECTIONS = (
    "switches", "binary_sensors", "sensors", "meters",
    "numbers", "lights", "valves", "climate", "buttons", "selects",
    "covers",
)
_ALL_SECTIONS = _MERGE_SECTIONS + ("texts", "unclear")

_KIND_DOMAIN = {
    "switches": "switch",
    "binary_sensors": "binary_sensor",
    "sensors": "sensor",
    "meters": "sensor",
    "numbers": "number",
    "lights": "light",
    "valves": "valve",
    "climate": "climate",
    "buttons": "button",
    "selects": "select",
    "covers": "cover",
}

_KIND_BY_SECTION = {
    "switches": "switch",
    "binary_sensors": "binary",
    "sensors": "sensor",
    "meters": "meter",
    "numbers": "number",
    "lights": "light",
    "valves": "valve",
    "climate": "climate",
    "buttons": "button",
    "selects": "select",
    "covers": "cover",
}

_TYPE_TO_SECTION = {
    "switch": "switches",
    "binary": "binary_sensors",
    "binary_sensor": "binary_sensors",
    "sensor": "sensors",
    "meter": "meters",
    "number": "numbers",
    "light": "lights",
    "valve": "valves",
    "climate": "climate",
    "button": "buttons",
    "select": "selects",
    "cover": "covers",
}

_DEVICE_CLASSES_BY_TYPE: dict[str, frozenset[str]] = {
    "sensor": frozenset({
        "apparent_power", "aqi", "area", "atmospheric_pressure", "battery",
        "blood_glucose_concentration", "carbon_dioxide", "carbon_monoxide",
        "conductivity", "current", "data_rate", "data_size", "date", "distance",
        "duration", "energy", "energy_storage", "enum", "frequency", "gas",
        "humidity", "illuminance", "irradiance", "moisture", "monetary",
        "nitrogen_dioxide", "nitrogen_monoxide", "nitrous_oxide", "ozone",
        "pm1", "pm10", "pm25", "power", "power_factor", "precipitation",
        "precipitation_intensity", "pressure", "reactive_energy",
        "reactive_power", "signal_strength", "sound_pressure", "speed",
        "sulphur_dioxide", "temperature", "timestamp",
        "volatile_organic_compounds", "volatile_organic_compounds_parts",
        "voltage", "volume", "volume_flow_rate", "volume_storage", "water",
        "weight", "wind_direction", "wind_speed",
    }),
    "meter": frozenset({
        "apparent_power", "area", "atmospheric_pressure", "battery",
        "carbon_dioxide", "carbon_monoxide", "conductivity", "current",
        "data_rate", "data_size", "distance", "duration", "energy",
        "energy_storage", "frequency", "gas", "humidity", "illuminance",
        "irradiance", "moisture", "monetary", "power", "power_factor",
        "precipitation", "precipitation_intensity", "pressure",
        "reactive_energy", "reactive_power", "signal_strength",
        "sound_pressure", "speed", "temperature", "voltage", "volume",
        "volume_flow_rate", "volume_storage", "water", "weight",
        "wind_direction", "wind_speed",
    }),
    "binary": frozenset({
        "battery", "battery_charging", "cold", "connectivity", "door",
        "garage_door", "gas", "heat", "light", "lock", "moisture", "motion",
        "moving", "occupancy", "opening", "plug", "power", "presence",
        "problem", "running", "safety", "smoke", "sound", "tamper", "update",
        "vibration", "window",
    }),
    "cover": frozenset({
        "awning", "blind", "curtain", "damper", "door", "garage",
        "garage_door", "gate", "shade", "shutter", "window",
    }),
}

_SERVICE_BASES = (
    "ip", "transport", "connectivity", "diagnostics", "rele_t_heat", "status",
)
_SERVICE_SUFFIXES = ("_status", "_connectivity", "_transport", "_diagnostics")


def _normalize_model(model: str) -> str:
    return str(model).lower().replace("-", "_").strip()


def _normalize_signal(signal: str) -> str:
    return signal.replace("-", "_")


def _is_service_entity(base: str) -> bool:
    base = _normalize_signal(base)
    if base.startswith("ujin_"):
        return True
    return base in _SERVICE_BASES or base.endswith(_SERVICE_SUFFIXES)


def _allowed_device_classes(kind: str) -> frozenset[str]:
    if kind in ("sensor", "meter"):
        return _DEVICE_CLASSES_BY_TYPE["sensor" if kind == "sensor" else "meter"]
    if kind in ("binary", "binary_sensor"):
        return _DEVICE_CLASSES_BY_TYPE["binary"]
    if kind == "cover":
        return _DEVICE_CLASSES_BY_TYPE["cover"]
    return frozenset()


def _validate_device_class(dev_id: str, signal: str, kind: str, dev_class: Any) -> str | None:
    if dev_class is None or dev_class == "":
        return None
    dc = str(dev_class).strip().lower()
    if not dc:
        return None
    allowed = _allowed_device_classes(kind)
    if not allowed:
        _LOGGER.warning(
            "UJIN %s/%s: device_class %r не применим к типу %s — сброшен в None",
            dev_id, signal, dev_class, kind,
        )
        return None
    if dc not in allowed:
        _LOGGER.warning(
            "UJIN %s/%s: device_class %r не входит в допустимые для %s — сброшен в None",
            dev_id, signal, dev_class, kind,
        )
        return None
    return dc


def _signal_is_zero_or_missing(val: Any) -> bool:
    """True, если сигнал-условие отсутствует или равен нулю."""
    if val is None:
        return True
    if isinstance(val, (int, float)):
        return int(val) == 0
    try:
        return int(val) == 0
    except (TypeError, ValueError):
        s = str(val).strip().lower()
        if s in ("0", "", "false", "off", "no"):
            return True
        return False


def _merge_section_by_signal(
    base_list: list[dict[str, Any]],
    version_list: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    if version_list is None or version_list == []:
        return list(base_list)
    ver_by_signal = {
        d["signal"]: d
        for d in version_list
        if isinstance(d, dict) and d.get("signal")
    }
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for desc in base_list:
        sig = desc.get("signal")
        if not sig:
            continue
        if sig in ver_by_signal:
            out.append({**desc, **ver_by_signal[sig]})
            seen.add(sig)
        else:
            out.append(desc)
    for desc in version_list:
        sig = desc.get("signal") if isinstance(desc, dict) else None
        if sig and sig not in seen:
            out.append(desc)
    return out


def strip_empty_sections(data: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(data, dict):
        return data
    for key, body in data.items():
        if key.startswith("_") or not isinstance(body, dict):
            continue
        containers: list[dict[str, Any]] = []
        base = body.get("base")
        if isinstance(base, dict):
            containers.append(base)
        versions = body.get("versions")
        if isinstance(versions, dict):
            containers.extend(v for v in versions.values() if isinstance(v, dict))
        if not isinstance(base, dict) and not isinstance(versions, dict):
            containers.append(body)
        for c in containers:
            c.pop("unclear", None)
            for sec in list(c.keys()):
                if sec in _ALL_SECTIONS:
                    if isinstance(c[sec], list) and len(c[sec]) == 0:
                        del c[sec]
    return data


class UjinManifest:
    def __init__(self, data: dict[str, Any]):
        self._data = data

    def _templates(self) -> dict[str, dict[str, Any]]:
        t = self._data.get("_templates", {})
        return t if isinstance(t, dict) else {}

    def _resolve_list(self, lst: list[Any], section: str) -> list[dict[str, Any]]:
        templates = self._templates()
        out: list[dict[str, Any]] = []
        for item in lst:
            if isinstance(item, str):
                tmpl = templates.get(item)
                if not isinstance(tmpl, dict):
                    _LOGGER.warning("UJIN: template %s not found", item)
                    continue
                ttype = tmpl.get("type")
                expected_section = _TYPE_TO_SECTION.get(ttype) if ttype else None
                if expected_section and expected_section != section:
                    _LOGGER.warning(
                        "UJIN: template %s has type=%s (expected section %s), "
                        "but used in section %s — skipped",
                        item, ttype, expected_section, section,
                    )
                    continue
                out.append(tmpl)
            elif isinstance(item, dict):
                out.append(item)
        return out

    def model(self, model: str | None, version: str | None = None) -> dict[str, Any] | None:
        if not model:
            return None
        key = _normalize_model(model)
        if key not in self._data:
            return None
        body = self._data[key]
        if not isinstance(body, dict):
            return None

        if any(k in body for k in _ALL_SECTIONS) and "base" not in body:
            sections: dict[str, Any] = {}
            for k in _ALL_SECTIONS:
                if k in body and isinstance(body[k], list):
                    sections[k] = self._resolve_list(body[k], k)
            return sections

        base = body.get("base") or {}
        versions = body.get("versions") or {}
        if not isinstance(base, dict):
            return None

        version_body = None
        if version and isinstance(versions, dict):
            version_body = versions.get(version)
            if not isinstance(version_body, dict):
                version_body = None

        sections: dict[str, Any] = {}
        for k in _MERGE_SECTIONS:
            base_list = self._resolve_list(
                base.get(k) if isinstance(base.get(k), list) else [], k
            )
            version_list = None
            if isinstance(version_body, dict) and isinstance(version_body.get(k), list):
                version_list = self._resolve_list(version_body.get(k), k)
            if version_list is not None:
                sections[k] = _merge_section_by_signal(base_list, version_list)
            else:
                sections[k] = _merge_section_by_signal(base_list, None)

        return sections

    def device_name(self, model: str | None) -> str | None:
        if not model:
            return None
        key = _normalize_model(model)
        if key not in self._data:
            return None
        body = self._data[key]
        if not isinstance(body, dict):
            return None
        name = body.get("device_name")
        return str(name) if name else None

    def manufacturer(self, model: str | None) -> str | None:
        if not model:
            return None
        key = _normalize_model(model)
        if key not in self._data:
            return None
        body = self._data[key]
        if not isinstance(body, dict):
            return None
        val = body.get("manufacturer")
        return str(val) if val else None


_manifest: UjinManifest | None = None
_manifest_mtime: float | None = None


def get_manifest() -> UjinManifest:
    global _manifest, _manifest_mtime
    path = Path(__file__).parent / _MANIFEST_FILE
    try:
        mtime = path.stat().st_mtime
    except OSError:
        _manifest = UjinManifest({})
        _manifest_mtime = None
        return _manifest
    if _manifest is None or mtime != _manifest_mtime:
        try:
            _manifest = UjinManifest(json.loads(path.read_text(encoding="utf-8")))
            _manifest_mtime = mtime
            _LOGGER.info("UJIN манифест загружен (sync): %s", path.name)
        except (OSError, ValueError) as err:
            _LOGGER.warning("UJIN: failed to read manifest: %s", err)
            if _manifest is None:
                _manifest = UjinManifest({})
    return _manifest


async def async_get_manifest(hass: HomeAssistant) -> UjinManifest:
    global _manifest, _manifest_mtime
    path = Path(__file__).parent / _MANIFEST_FILE
    try:
        mtime = await hass.async_add_executor_job(lambda: path.stat().st_mtime)
    except OSError:
        _manifest = UjinManifest({})
        _manifest_mtime = None
        return _manifest
    if _manifest is None or mtime != _manifest_mtime:
        text = await hass.async_add_executor_job(path.read_text, "utf-8")
        _manifest = UjinManifest(json.loads(text))
        _manifest_mtime = mtime
        _LOGGER.info("UJIN манифест загружен: %s", path.name)
    return _manifest


def get_module_model(code: int | str) -> str | None:
    manifest = get_manifest()._data
    modules = manifest.get("_modules", {})
    if not isinstance(modules, dict):
        return None
    return modules.get(str(code))


def is_known_model(model: str | None) -> bool:
    if not model:
        return False
    key = _normalize_model(model)
    return key in get_manifest()._data


def manifest_device_name(model: str | None) -> str | None:
    if not is_known_model(model):
        return None
    return get_manifest().device_name(model)


def manifest_manufacturer(model: str | None) -> str | None:
    if not is_known_model(model):
        return None
    return get_manifest().manufacturer(model)


@dataclass(slots=True)
class ManifestSpec:
    signal: str
    kind: str
    category: str
    translation_key: str
    unique_id: str
    name: str | None = None
    inverted_by: str | None = None
    enabled_by: str | None = None
    cloud: bool = False
    device_class: str | None = None
    unit: str | None = None
    icon: str | None = None
    state_class: str | None = None
    min: float | None = None
    max: float | None = None
    step: float | None = None
    alarm_key: str | None = None
    brightness_max_key: str | None = None
    options: list[dict[str, Any]] | None = None
    value_map: dict[str, str] | None = None
    text: bool = False
    timestamp: bool = False
    utc: str | int | float | None = None
    reset_after: int | None = None
    features: dict[str, Any] | None = None
    position_signal: str | None = None
    position_max: float | None = None
    tilt_signal: str | None = None
    tilt_max: float | None = None
    manufacturer: str | None = None


def manifest_specs(dev: dict[str, Any], section: str) -> list[ManifestSpec]:
    model = dev.get("_model")
    if not is_known_model(model):
        return []

    version = str((dev.get("signals") or {}).get("ver") or "") or None
    sections = get_manifest().model(model, version)
    if not sections:
        return []

    dev_id = str(dev["id"])
    kind = _KIND_BY_SECTION[section]
    out: list[ManifestSpec] = []
    for desc in sections.get(section, []):
        if desc.get("disabled"):
            continue
        enabled_by = desc.get("enabled_by")
        if enabled_by:
            val = dev.get("signals", {}).get(enabled_by)
            if _signal_is_zero_or_missing(val):
                continue

        signal = desc["signal"]
        uid = f"{dev_id}_{_normalize_signal(signal)}"

        if kind in ("sensor", "meter"):
            uid = f"{uid}_sensor"
        elif kind == "light":
            uid = f"{uid}_light"
        elif kind == "cover":
            uid = f"{uid}_cover"

        safe_dc = _validate_device_class(dev_id, signal, kind, desc.get("device_class"))

        out.append(ManifestSpec(
            signal=signal,
            kind=kind,
            category=desc.get("category", "main"),
            translation_key=desc.get("name_key") or signal,
            unique_id=uid,
            name=desc.get("name"),
            inverted_by=desc.get("inverted_by"),
            enabled_by=enabled_by,
            cloud=desc.get("cloud", False),
            device_class=safe_dc,
            unit=desc.get("unit"),
            icon=desc.get("icon"),
            state_class=desc.get("state_class"),
            min=desc.get("min"),
            max=desc.get("max"),
            step=desc.get("step"),
            alarm_key=desc.get("alarm_key"),
            brightness_max_key=desc.get("brightness_max_key"),
            options=desc.get("options"),
            value_map=desc.get("value_map"),
            text=desc.get("text", False),
            timestamp=desc.get("timestamp", False),
            utc=desc.get("utc"),
            reset_after=desc.get("reset_after"),
            features=desc.get("features"),
            position_signal=desc.get("position_signal"),
            position_max=desc.get("position_max"),
            tilt_signal=desc.get("tilt_signal"),
            tilt_max=desc.get("tilt_max"),
            manufacturer=desc.get("manufacturer"),
        ))
    return out