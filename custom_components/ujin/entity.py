"""Shared entity base for Ujin Smart Home (local UDP + cloud)."""
from __future__ import annotations

from typing import Any

from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, SIGNAL_DEVICE_UPDATED, IP_ADDRESS_KEY


class UjinEntity(CoordinatorEntity, Entity):
    """Base for all Ujin entities.

    Provides shared device info and transport-aware availability:
    a locally seen device answers through the hub (recent pushes), any other
    device answers through the cloud status. No optimistic state is kept here.
    """

    # Говорим HA, что имя этой сущности нужно искать в translation_key
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
    ) -> None:
        super().__init__(coordinator)
        self._dev = dev
        self._hub = hub
        self._entry_id = entry_id
        self._serial = int(dev["id"])
        self._dev_id = str(dev["id"])
        kind = getattr(self, "entity_kind", None)
        self._attr_unique_id = (
            f"ujin_{self._dev_id}_{kind}" if kind else f"ujin_{self._dev_id}"
        )

    @property
    def _signals(self) -> dict[str, Any]:
        return self._dev.get("signals", {})

    @property
    def _transport(self) -> str:
        return self._dev.get("_transport", "cloud")

    @property
    def available(self) -> bool:
        device = self._hub.devices.get(self._serial) if self._hub else None
        if device is not None and device.available:
            return True
        if self._transport == "local":
            return device.available if device is not None else False
        return bool(self._dev.get("_is_online", True))

    @property
    def device_info(self):
        name = self._dev.get("name") or f"UJIN {self._dev_id}"
        room = self._dev.get("_room_name")
        area = self._dev.get("_area_name") or "Ujin"
        ver = self._signals.get("ver")
        
        # Забираем IP из сигналов (для локальных устройств он там есть)
        ip = self._signals.get(IP_ADDRESS_KEY)
        
        info = {
            "identifiers": {(DOMAIN, self._dev_id)},
            "name": f"{name} ({self._dev_id})",
            "manufacturer": "Ujin",
            "model": self._dev.get("_model") or None,
            "sw_version": str(ver) if ver not in (None, "") else None,
            "suggested_area": f"{area} - {room}" if room else area,
        }
        
        # Добавляем кликабельную ссылку на локальный IP
        if ip and isinstance(ip, str) and ip.strip():
            info["configuration_url"] = f"http://{ip.strip()}"
            
        return info

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, SIGNAL_DEVICE_UPDATED, self._handle_device_updated
            )
        )

    @callback
    def _handle_device_updated(self, serial: int) -> None:
        """Redraw on a device push (the only source of local truth)."""
        if serial == self._serial:
            self.async_write_ha_state()