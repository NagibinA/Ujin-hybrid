"""Diagnostics for the Ujin Smart Home integration."""
from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ConfigEntry
) -> dict[str, Any]:
    data = hass.data[DOMAIN].get(entry.entry_id, {})
    hub = data.get("hub")

    diagnostics: dict[str, Any] = {}

    if hub is not None:
        diagnostics["listen_port"] = hub.port
        diagnostics["devices"] = {
            str(serial): {
                "model": device.model,
                "ip_address": device.ip_address,
                "token_received": bool(device.token),
                "last_seen": device.last_seen.isoformat(),
                "available": device.available,
                "signals": device.signals,
                "last_raw": device.last_raw,
                "last_raw_packet": device.last_raw_packet,
            }
            for serial, device in hub.devices.items()
        }

    return diagnostics