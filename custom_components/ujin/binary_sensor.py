# binary_sensor.py
"""Binary sensor platform for Ujin Smart Home."""
from __future__ import annotations

import asyncio
from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_call_later

from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entity_base import UjinManifestEntity
from .platform_helpers import async_setup_manifest_platform
from .protocol import value_is_on


def _resolve_binary_device_class(name: str | None) -> BinarySensorDeviceClass | None:
    if not name:
        return None
    val = str(name).strip().lower()
    if not val:
        return None
    for member in BinarySensorDeviceClass:
        if member.value == val:
            return member
    return None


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
    def add_connectivity() -> None:
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_connectivity()
        )

    async def _async_add_connectivity() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            unique_id = f"{dev['id']}_connectivity"
            if unique_id in entities:
                continue
            ent = UjinConnectivitySensor(coordinator, dev, hub, entry.entry_id)
            entities[unique_id] = ent
            new_entities.append(ent)
        if new_entities:
            async_add_entities(new_entities)

    add_connectivity()
    entry.async_on_unload(
        async_dispatcher_connect(
            hass, SIGNAL_DEVICE_ADDED, lambda _serial: add_connectivity()
        )
    )
    entry.async_on_unload(coordinator.async_add_listener(add_connectivity))

    def factory(spec, coordinator, dev, hub, entry_id):
        if spec.reset_after is not None:
            return UjinManifestPulse(coordinator, dev, hub, entry_id, spec)
        dev_class = _resolve_binary_device_class(spec.device_class)
        return UjinManifestInput(
            coordinator, dev, hub, entry_id, spec, device_class=dev_class,
        )

    await async_setup_manifest_platform(
        hass, entry, async_add_entities, "binary_sensors", factory
    )


class UjinConnectivitySensor(UjinEntity, BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_name = "Статус"
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_connectivity"

    @property
    def is_on(self) -> bool:
        return self.available


class UjinManifestInput(UjinManifestEntity, BinarySensorEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec, device_class=None):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec)
        self._inv_key = spec.inverted_by
        if device_class is not None:
            self._attr_device_class = device_class

    @property
    def is_on(self) -> bool | None:
        raw = self._live_signal(self._signal_key)
        if raw is None:
            return None
        return value_is_on(raw)


class UjinManifestPulse(UjinManifestEntity, BinarySensorEntity):
    """Бинарный сенсор-импульс: on на reset_after мс после события."""

    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._init_manifest(spec)
        self._reset_ms = int(spec.reset_after or 0)
        if spec.device_class:
            self._attr_device_class = _resolve_binary_device_class(spec.device_class)

        self._is_on = False
        self._last_event: Any = None
        self._cancel = None

    @property
    def is_on(self) -> bool:
        return self._is_on

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "signal": self._signal,
            "reset_after_ms": self._reset_ms,
            "last_event": self._last_event,
        }

    def _safe_write_state(self) -> None:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            try:
                if self.hass and self.hass.loop:
                    self.hass.loop.call_soon_threadsafe(self.async_write_ha_state)
                    return
            except Exception:  # noqa: BLE001
                return
        try:
            self.async_write_ha_state()
        except Exception:  # noqa: BLE001
            pass

    def _trigger(self) -> None:
        self._is_on = True
        if self._cancel is not None:
            self._cancel()
        self._cancel = async_call_later(
            self.hass, self._reset_ms / 1000.0, self._reset
        )
        self._safe_write_state()

    def _reset(self, _now=None) -> None:
        self._cancel = None
        self._is_on = False
        self._safe_write_state()

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._last_event = self._live_signal(self._signal)

    @callback
    def _handle_device_updated(self, serial: int) -> None:
        if serial != self._serial:
            return
        value = self._live_signal(self._signal)
        if value is not None and value != self._last_event:
            self._last_event = value
            self._trigger()
        self._safe_write_state()

    async def async_will_remove_from_hass(self) -> None:
        if self._cancel is not None:
            self._cancel()
            self._cancel = None
        await super().async_will_remove_from_hass()