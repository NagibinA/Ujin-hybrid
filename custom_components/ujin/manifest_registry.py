"""Реконсиляция сущностей с манифестом (реестр HA)."""
from __future__ import annotations

import logging

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.entity_registry import RegistryEntryDisabler

from .manifest_entities import (
    _KIND_DOMAIN,
    _is_service_entity,
    _normalize_signal,
    async_get_manifest,
    get_manifest,
    is_known_model,
)

_LOGGER = logging.getLogger(__name__)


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