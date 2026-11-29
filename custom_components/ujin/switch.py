"""Switch platform for Ujin Smart Home."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import (
    CHILD_LOCK_KEY,
    DOMAIN,
    POWER_LOSS_MEMORY_KEY,
    RELAY_KEYS,
    SIGNAL_DEVICE_ADDED,
    LEAK_CONTROLLER_MODEL,
    LEAK_VALVE_KEY,
    LEAK_ALARM_KEY,
    LEAK_BUZZER_KEY,
)
from .entity import UjinEntity
from .protocol import value_is_on


def _switch_channels(dev: dict[str, Any]) -> list[tuple[str, str | None]]:
    channels: dict[str, str | None] = {}
    model = (dev.get("_model") or "").lower()
    for entry in dev.get("entries", []):
        controls = entry.get("controls") or []
        if controls and controls[0].get("type") == "switch":
            signal = entry["signal"]
            # На контроллере протечки rele-w уже представлен сущностью-клапаном;
            # общий свитч из облака дублирует его с инверсией (ON = закрыт) — не создаём.
            if LEAK_CONTROLLER_MODEL in model and signal == LEAK_VALVE_KEY:
                continue
            channels[signal] = entry.get("name")
    if dev.get("_transport") == "local":
        for key in RELAY_KEYS:
            if key in dev.get("signals", {}):
                channels.setdefault(key, None)
    return list(channels.items())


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
    def add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            signals = dev.get("signals", {})
            model = (dev.get("_model") or "").lower()

            for signal, channel_name in _switch_channels(dev):
                unique_id = f"{dev['id']}_{signal}"
                if unique_id not in entities:
                    ent = UjinSwitch(coordinator, dev, hub, entry.entry_id, signal, channel_name)
                    entities[unique_id] = ent
                    new_entities.append(ent)

            if CHILD_LOCK_KEY in signals:
                unique_id = f"{dev['id']}_kid_bl_2"
                if unique_id not in entities:
                    ent = UjinChildLockSwitch(coordinator, dev, hub, entry.entry_id)
                    entities[unique_id] = ent
                    new_entities.append(ent)

            if POWER_LOSS_MEMORY_KEY in signals:
                unique_id = f"{dev['id']}_lkw_flag"
                if unique_id not in entities:
                    ent = UjinPowerLossMemorySwitch(coordinator, dev, hub, entry.entry_id)
                    entities[unique_id] = ent
                    new_entities.append(ent)

            if LEAK_CONTROLLER_MODEL in model or LEAK_ALARM_KEY in signals:
                unique_id = f"{dev['id']}_leak_reset"
                if unique_id not in entities:
                    ent = UjinLeakResetSwitch(coordinator, dev, hub, entry.entry_id)
                    entities[unique_id] = ent
                    new_entities.append(ent)

                if LEAK_BUZZER_KEY in signals:
                    unique_id = f"{dev['id']}_leak_buzzer"
                    if unique_id not in entities:
                        ent = UjinLeakBuzzerSwitch(coordinator, dev, hub, entry.entry_id)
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


class UjinSwitch(UjinEntity, SwitchEntity):
    def __init__(self, coordinator, dev, hub, entry_id, signal, channel_name):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = signal
        self._attr_unique_id = f"{self._dev_id}_{signal}"
        self._attr_name = channel_name or signal

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(self._signal, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {self._signal: 0})


class UjinChildLockSwitch(UjinEntity, SwitchEntity):
    entity_kind = "child_lock"
    _attr_translation_key = "child_lock"
    _attr_icon = "mdi:lock"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_kid_bl_2"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(CHILD_LOCK_KEY, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {CHILD_LOCK_KEY: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {CHILD_LOCK_KEY: 0})


class UjinPowerLossMemorySwitch(UjinEntity, SwitchEntity):
    entity_kind = "power_loss_memory"
    _attr_translation_key = "power_loss_memory"
    _attr_icon = "mdi:power-plug-battery"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_lkw_flag"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(POWER_LOSS_MEMORY_KEY, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {POWER_LOSS_MEMORY_KEY: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {POWER_LOSS_MEMORY_KEY: 0})


class UjinLeakResetSwitch(UjinEntity, SwitchEntity):
    _attr_name = "Сброс тревоги"
    _attr_icon = "mdi:bell-off"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_leak_reset"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(LEAK_ALARM_KEY, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        pass

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {LEAK_ALARM_KEY: 0})


class UjinLeakBuzzerSwitch(UjinEntity, SwitchEntity):
    _attr_name = "Зуммер тревоги"
    _attr_icon = "mdi:bullhorn"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator, dev, hub, entry_id):
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_leak_buzzer"

    @property
    def is_on(self) -> bool:
        return value_is_on(self._signals.get(LEAK_BUZZER_KEY, 0))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {LEAK_BUZZER_KEY: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await async_send_device_changes(self.hass, self._entry_id, self._serial, {LEAK_BUZZER_KEY: 0})
