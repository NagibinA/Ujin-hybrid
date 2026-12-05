"""Select platform for UJIN (manifest selects)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import async_send_device_changes
from .const import DOMAIN, SIGNAL_DEVICE_ADDED
from .entity import UjinEntity
from .manifest_entities import is_known_model, manifest_specs

# Маппинг цветов (название -> код)
COLOR_MAP = {
    "Выключен": 4278190080,
    "Белый": 4294967295,
    "Красный": 4294901760,
    "Синий": 4278190335,
    "Морская волна": 4278255615,
    "Фуксин": 4294902015,
    "Серый": 4286611584,
    "Зеленый": 4278222848,
    "Ярко-зеленый": 4278255360,
    "Темно-бордовый": 4286578688,
    "Темно-синий": 4278190208,
    "Тёмно-Синий": 200,
    "Оливковый": 4286611456,
    "Фиолетовый": 4286578816,
    "Серо-зеленый": 4278222976,
    "Желтый": 4294967040,
    "Тёмно-Красный": 13107200,
}
CODE_TO_COLOR = {v: k for k, v in COLOR_MAP.items()}

# Маппинг типов выключателя (tps)
TPS_MAP = {
    "Не использовать": 0,
    "Стандартный": 1,
    "Проходной": 2,
    "Без фиксации замыкающий": 3,
    "Без фиксации размыкающий": 4,
}
TPS_TO_CODE = {v: k for k, v in TPS_MAP.items()}

# Маппинг чувствительности сенсорных кнопок (ring-sense)
RING_SENSE_MAP = {
    "Высокая": 1,
    "Средняя": 2,
    "Низкая": 7,
}
RING_SENSE_TO_CODE = {v: k for k, v in RING_SENSE_MAP.items()}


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
        hass.loop.call_soon_threadsafe(
            hass.async_create_task, _async_add_device_entities()
        )

    async def _async_add_device_entities() -> None:
        new_entities = []
        for dev in coordinator.data or []:
            if not is_known_model(dev.get("_model")):
                continue

            for spec in manifest_specs(dev, "selects"):
                if spec.unique_id in entities:
                    continue
                
                ent = UjinManifestSelect(
                    coordinator, dev, hub, entry.entry_id, spec
                )
                entities[spec.unique_id] = ent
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


class UjinManifestSelect(UjinEntity, SelectEntity):
    def __init__(self, coordinator, dev, hub, entry_id, spec):
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal = spec.signal
        self._attr_unique_id = spec.unique_id
        
        if spec.name:
            self._attr_name = spec.name
        elif spec.translation_key:
            self._attr_translation_key = spec.translation_key
        else:
            self._attr_name = spec.signal

        if self._signal in ("ledstat-on", "ledstat-off"):
            self._attr_options = list(COLOR_MAP.keys())
            self._select_type = "color"
        elif self._signal in ("tps1", "tps2"):
            self._attr_options = list(TPS_MAP.keys())
            self._select_type = "tps"
        elif self._signal == "ring-sense":
            self._attr_options = list(RING_SENSE_MAP.keys())
            self._select_type = "ring-sense"
        else:
            opts = spec.options or ""
            self._attr_options = [o.strip() for o in opts.split(",") if o.strip()]
            self._select_type = "generic"
            
        if spec.icon:
            self._attr_icon = spec.icon
            
        if spec.category == "config":
            self._attr_entity_category = EntityCategory.CONFIG
        elif spec.category == "diagnostic":
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def current_option(self) -> str | None:
        val = self._signals.get(self._signal)
        if val is None:
            return None
            
        try:
            int_val = int(val)
        except (ValueError, TypeError):
            return str(val)

        if self._select_type == "color":
            return CODE_TO_COLOR.get(int_val)
        elif self._select_type == "tps":
            return TPS_TO_CODE.get(int_val)
        elif self._select_type == "ring-sense":
            return RING_SENSE_TO_CODE.get(int_val)
        return str(val)

    async def async_select_option(self, option: str) -> None:
        if self._select_type == "color":
            val = COLOR_MAP.get(option, 0)
        elif self._select_type == "tps":
            val = TPS_MAP.get(option, 0)
        elif self._select_type == "ring-sense":
            val = RING_SENSE_MAP.get(option, 0)
        else:
            val = option
            
        await async_send_device_changes(
            self.hass,
            self._entry_id,
            self._serial,
            {self._signal: val},
        )