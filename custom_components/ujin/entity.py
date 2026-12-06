"""Shared entity base for Ujin Smart Home."""
from __future__ import annotations

from typing import Any

from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, SIGNAL_DEVICE_UPDATED, IP_ADDRESS_KEY


class UjinEntity(CoordinatorEntity):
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
        self._attr_unique_id = f"ujin_{self._dev_id}"
        # По умолчанию считаем, что сигнал приходит из облака (если не переопределено)
        self._is_cloud = True

    @property
    def _signals(self) -> dict[str, Any]:
        return self._dev.get("signals", {})

    @property
    def _transport(self) -> str:
        return self._dev.get("_transport", "cloud")

    @property
    def available(self) -> bool:
        device = self._hub.devices.get(self._serial) if self._hub else None
        if self._transport == "local":
            return device.available if device is not None else False
        # Транспорт cloud
        if not self._is_cloud:
            # Сигнал не приходит из облака, и локально недоступен -> недоступно
            return False
        return bool(self._dev.get("_is_online", True))

    @property
    def device_info(self):
        room = self._dev.get("_room_name")
        area = self._dev.get("_area_name") or "Ujin"
        ver = self._signals.get("ver")
        ip = self._signals.get(IP_ADDRESS_KEY)

        info = {
            "identifiers": {(DOMAIN, self._dev_id)},
            "manufacturer": "Ujin",
            "model": self._dev.get("_model") or None,
            "sw_version": str(ver) if ver not in (None, "") else None,
            "suggested_area": f"{area} - {room}" if room else area,
        }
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
        if serial == self._serial:
            self.async_write_ha_state()