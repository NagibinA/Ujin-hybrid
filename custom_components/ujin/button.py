"""Button platform for UJIN (manifest buttons + raw packet download)."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    data = hass.data[DOMAIN][entry.entry_id]
    coordinator = data["coordinator"]
    hub = data.get("hub")
    entities: dict[str, Any] = {}

    @callback
    def add_raw_buttons() -> None:
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_raw_buttons()
        )

    async def _async_add_raw_buttons() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            raw_uid = f"{dev['id']}_raw_packet"
            if raw_uid in entities:
                continue
            ent = UjinRawPacketButton(coordinator, dev, hub, entry.entry_id)
            entities[raw_uid] = ent
            new_entities.append(ent)
        if new_entities:
            async_add_entities(new_entities)

    add_raw_buttons()
    entry.async_on_unload(
        async_dispatcher_connect(
            hass, SIGNAL_DEVICE_ADDED, lambda _serial: add_raw_buttons()
        )
    )
    entry.async_on_unload(coordinator.async_add_listener(add_raw_buttons))

    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "buttons",
        lambda spec, coordinator, dev, hub, entry_id: UjinManifestButton(
            coordinator, dev, hub, entry_id, spec
        ),
    )


class UjinManifestButton(UjinManifestEntity, ButtonEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec, fallback_name=spec.signal)

    async def async_press(self) -> None:
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: 1},
        )


class UjinRawPacketButton(UjinEntity, ButtonEntity):
    """Кнопка для скачивания последнего сырого пакета устройства."""

    _attr_name = "Скачать сырой пакет"
    _attr_icon = "mdi:download"
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_raw_packet"
        self._is_cloud = True

    @property
    def available(self) -> bool:
        device = self._hub.devices.get(self._serial) if self._hub else None
        return device is not None and bool(device.last_raw_packet or device.last_raw)

    async def async_press(self) -> None:
        if self._hub is None:
            _LOGGER.warning("UJIN: hub not available for raw packet %s", self._serial)
            return
        device = self._hub.devices.get(self._serial)
        if device is None or not (device.last_raw_packet or device.last_raw):
            _LOGGER.warning("UJIN: no raw packet for device %s", self._serial)
            return
        await self.hass.async_add_executor_job(
            self._hub.save_raw_packet, self._serial
        )