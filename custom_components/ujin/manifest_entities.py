"""Сборка сущностей из ujin_device_manifest.json (механизм 4.3.0)."""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.entity_registry import RegistryEntryDisabler

_LOGGER = logging.getLogger(__name__)

_MANIFEST_FILE = "ujin_device_manifest.json"

_MERGE_SECTIONS = (
    "switches", "binary_sensors", "sensors", "meters",
    "numbers", "lights", "valves", "climate", "buttons", "selects",
)
_ALL_SECTIONS = _MERGE_SECTIONS + ("unclear",)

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
}

# Соответствие "type" в шаблоне -> имя секции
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


def _merge_unclear(
    base_list: list[dict[str, Any]],
    version_list: list[dict[str, Any]] | None,
) -> list[dict[str, Any]]:
    out = list(base_list or [])
    if version_list:
        out.extend(version_list)
    return out


class UjinManifest:
    def __init__(self, data: dict[str, Any]):
        self._data = data

    def _templates(self) -> dict[str, dict[str, Any]]:
        t = self._data.get("_templates", {})
        return t if isinstance(t, dict) else {}

    def _resolve_list(self, lst: list[Any], section: str) -> list[dict[str, Any]]:
        """Разворачивает строки-шаблоны в словари и проверяет type."""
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

        sections["unclear"] = _merge_unclear(
            base.get("unclear") if isinstance(base.get("unclear"), list) else [],
            version_body.get("unclear") if isinstance(version_body, dict) else None,
        )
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


_manifest: UjinManifest | None = None
_manifest_mtime: float | None = None


def get_manifest() -> UjinManifest:
    global _manifest, _manifest_mtime
    if _manifest is None:
        path = Path(__file__).parent / _MANIFEST_FILE
        try:
            mtime = path.stat().st_mtime
        except OSError:
            _manifest = UjinManifest({})
            _manifest_mtime = None
            return _manifest
        _manifest = UjinManifest(json.loads(path.read_text(encoding="utf-8")))
        _manifest_mtime = mtime
        _LOGGER.info("UJIN манифест загружен (sync fallback): %s", path.name)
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
    """Возвращает модель для виртуального модуля по его коду."""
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
    features: dict[str, Any] | None = None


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
        enabled_by = desc.get("enabled_by")
        if enabled_by:
            val = dev.get("signals", {}).get(enabled_by)
            if val is None or int(val) == 0:
                continue
        
        signal = desc["signal"]
        uid = f"{dev_id}_{_normalize_signal(signal)}"
        
        if kind in ("sensor", "meter"):
            uid = f"{uid}_sensor"
        elif kind == "light":
            uid = f"{uid}_light"
            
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
            device_class=desc.get("device_class"),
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
            features=desc.get("features"),
        ))
    return out


async def async_reconcile_manifest_entities(hass: HomeAssistant) -> None:
    await async_get_manifest(hass)
    manifest = get_manifest()
    er_reg = er.async_get(hass)
    dr_reg = dr.async_get(hass)

    for entry in hass.config_entries.async_entries("ujin"):
        for dev_entry in dr.async_entries_for_config_entry(dr_reg, entry.entry_id):
            dev_id = next(
                (d for domain, d in dev_entry.identifiers if domain == "ujin"), None
            )
            if not dev_id:
                continue
                
            if not is_known_model(dev_entry.model):
                continue
                
            version = dev_entry.sw_version or None
            sections = manifest.model(dev_entry.model, version) or {}
            working: set[str] = set()
            for sec, dom in _KIND_DOMAIN.items():
                for desc in sections.get(sec, []):
                    base_sig = _normalize_signal(desc["signal"])
                    working.add(f"{base_sig}_{dom}")

            for reg_entry in er.async_entries_for_device(er_reg, dev_entry.id):
                if reg_entry.platform != "ujin":
                    continue
                if not reg_entry.unique_id.startswith(f"{dev_id}_"):
                    continue
                base = reg_entry.unique_id.removeprefix(f"{dev_id}_")
                if _is_service_entity(base):
                    continue
                if base in working:
                    if reg_entry.disabled_by == RegistryEntryDisabler.INTEGRATION:
                        er_reg.async_update_entity(reg_entry.entity_id, disabled_by=None)
                        _LOGGER.info("UJIN: %s возвращена (манифест)", reg_entry.entity_id)