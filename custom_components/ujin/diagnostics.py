"""Diagnostics for the merged Ujin Smart Home integration."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN
from .helpers import is_dimmer

_SECRET_KEYS = frozenset(("token",))

_DEVICE_META_KEYS = (
    "id",
    "name",
    "signals",
    "_model",
    "_transport",
    "_area_name",
    "_area_guid",
    "_room_name",
    "_is_online",
    "_status_title",
    "_device_name",
    "entries",
)


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ConfigEntry
) -> dict[str, Any]:
    data = hass.data[DOMAIN][entry.entry_id]
    hub = data.get("hub")
    coordinator = data.get("coordinator")

    diagnostics: dict[str, Any] = {}

    if hub is not None:
        diagnostics["listen_port"] = hub.port
        diagnostics["local_devices"] = {
            str(serial): {
                "model": device.model,
                "ip_address": device.ip_address,
                "management_port": device.management_port,
                "token_received": bool(device.token),
                "last_seen": device.last_seen.isoformat(),
                "available": device.available,
                "is_dimmer": is_dimmer(device),
                "signals": {
                    key: value
                    for key, value in device.signals.items()
                    if key not in _SECRET_KEYS
                },
            }
            for serial, device in hub.devices.items()
        }

    if coordinator is not None:
        diagnostics["coordinator_devices"] = {
            str(dev.get("id")): {
                "name": dev.get("name"),
                "model": dev.get("_model"),
                "transport": dev.get("_transport"),
                "area": dev.get("_area_name"),
                "room": dev.get("_room_name"),
                "is_online": dev.get("_is_online"),
                "signals": {
                    key: value
                    for key, value in dev.get("signals", {}).items()
                    if key not in _SECRET_KEYS
                },
                "cloud_entries": [
                    {k: item.get(k) for k in ("signal", "name", "value")}
                    for item in dev.get("entries", [])
                ],
            }
            for dev in (coordinator.data or [])
        }

    return diagnostics
