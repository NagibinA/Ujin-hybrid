"""Sensor platform for Ujin Smart Home (curated measurements + diagnostics)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    BOARD_TEMPERATURE_KEY,
    DOMAIN,
    IP_ADDRESS_KEY,
    RELE_T_KEY,
    SIGNAL_DEVICE_ADDED,
    TREG_ERR_KEY,
)
from .entity import UjinEntity
from .protocol import value_is_on

# signal_key -> (translation_key, device_class, unit)
SENSOR_DESCRIPTIONS: dict[str, tuple[str, Any, str | None]] = {
    "term": ("sensor_term", SensorDeviceClass.TEMPERATURE, "°C"),
    "term-sex": ("sensor_term_sex", SensorDeviceClass.TEMPERATURE, "°C"),
    "brd-term": ("sensor_brd_term", SensorDeviceClass.TEMPERATURE, "°C"),
    "hum": ("sensor_hum", SensorDeviceClass.HUMIDITY, "%"),
    "lux": ("sensor_lux", SensorDeviceClass.ILLUMINANCE, "lx"),
    "co2": ("sensor_co2", SensorDeviceClass.CO2, "ppm"),
    "rssi": ("sensor_rssi", SensorDeviceClass.SIGNAL_STRENGTH, "dBm"),
    "in1-mea": ("sensor_in1_mea", None, None),
    "in2adc": ("sensor_in2adc", None, None),
    "in2-hyst": ("sensor_in2_hyst", None, None),
    "imp1": ("sensor_imp1", None, None),
}

# Профили облачных виртуальных счётчиков (controls.type == "graph").
# Префикс сигнала -> (device_class, единица измерения).
GRAPH_METER_PROFILES: dict[str, tuple[Any, str]] = {
    "kvh": (SensorDeviceClass.ENERGY, "kWh"),
    "vod": (SensorDeviceClass.WATER, "m³"),
    "gaz": (SensorDeviceClass.GAS, "m³"),
}

REGULATOR_STATE_OPTIONS = ("heating", "pause", "off")
_REGULATOR_STATE_MAP = {0: "heating", 1: "pause", 255: "off"}

HEATING_STATE_OPTIONS = ("heating", "idle")


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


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

            # Виртуальные счётчики из облака (controls.type == "graph"):
            # kvh-t1, kvh-t2 и т. п. Значение приходит только из облачного
            # опроса и хранится в dev["signals"] как облачный-only ключ.
            for cloud_entry in dev.get("entries", []):
                controls = cloud_entry.get("controls") or []
                if not controls or controls[0].get("type") != "graph":
                    continue
                signal = cloud_entry.get("signal")
                if not signal:
                    continue
                unique_id = f"{dev['id']}_{signal}_sensor"
                if unique_id in entities:
                    continue
                ent = UjinMeterSensor(
                    coordinator, dev, hub, entry.entry_id,
                    signal, cloud_entry.get("name"),
                )
                entities[unique_id] = ent
                new_entities.append(ent)

            # Обычные сенсоры
            for key, (translation_key, dev_class, unit) in SENSOR_DESCRIPTIONS.items():
                if key not in signals:
                    continue
                unique_id = f"{dev['id']}_{key}_sensor"
                if unique_id in entities:
                    continue
                ent = UjinSensor(
                    coordinator, dev, hub, entry.entry_id,
                    key, translation_key, dev_class, unit,
                )
                entities[unique_id] = ent
                new_entities.append(ent)

            # IP-адрес
            if IP_ADDRESS_KEY in signals:
                unique_id = f"{dev['id']}_ip"
                if unique_id not in entities:
                    ent = UjinIpSensor(coordinator, dev, hub, entry.entry_id)
                    entities[unique_id] = ent
                    new_entities.append(ent)

            # Транспорт
            unique_id = f"{dev['id']}_transport"
            if unique_id not in entities:
                ent = UjinTransportSensor(coordinator, dev, hub, entry.entry_id)
                entities[unique_id] = ent
                new_entities.append(ent)

            # Состояние регулятора
            if TREG_ERR_KEY in signals:
                unique_id = f"{dev['id']}_treg_err"
                if unique_id not in entities:
                    ent = UjinRegulatorStateSensor(
                        coordinator, dev, hub, entry.entry_id
                    )
                    entities[unique_id] = ent
                    new_entities.append(ent)

            # Нагрев (rele-t)
            if RELE_T_KEY in signals:
                unique_id = f"{dev['id']}_rele_t_heat"
                if unique_id not in entities:
                    ent = UjinHeatingSensor(
                        coordinator, dev, hub, entry.entry_id
                    )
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


class UjinSensor(UjinEntity, SensorEntity):
    """One curated measurement; noisy raw signals stay disabled."""

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
        signal_key: str,
        translation_key: str,
        device_class,
        unit: str | None,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = signal_key
        self._attr_unique_id = f"{self._dev_id}_{signal_key}_sensor"

        # Явные имена на случай, если переводы не подхватились
        names = {
            "sensor_term": "Температура воздуха",
            "sensor_term_sex": "Температура пола",
            "sensor_brd_term": "Температура платы",
            "sensor_hum": "Влажность",
            "sensor_lux": "Освещённость",
            "sensor_co2": "CO2",
            "sensor_rssi": "Уровень сигнала",
            "sensor_in1_mea": "Вход 1",
            "sensor_in2adc": "Вход 2 (ADC)",
            "sensor_in2_hyst": "Вход 2 (гистерезис)",
            "sensor_imp1": "Импульсы",
        }
        self._attr_name = names.get(translation_key, translation_key)
        self._attr_translation_key = translation_key

        self._attr_device_class = device_class
        self._attr_native_unit_of_measurement = unit
        if device_class is not None:
            self._attr_state_class = SensorStateClass.MEASUREMENT

        # Диагностика
        if signal_key in ("rssi", BOARD_TEMPERATURE_KEY):
            self._attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def native_value(self) -> float | None:
        return _as_float(self._signals.get(self._signal_key))


class UjinMeterSensor(UjinEntity, SensorEntity):
    """Виртуальный счётчик из облака (controls.type == 'graph').

    Счётчик собирается приложением из импульсного входа устройства
    (например, вход 1 din-рейки) и живёт только в облаке. Значение
    обновляется при каждом облачном опросе координатора.
    """

    def __init__(
        self,
        coordinator,
        dev: dict[str, Any],
        hub,
        entry_id: str,
        signal_key: str,
        name: str | None = None,
    ) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._signal_key = signal_key
        self._attr_unique_id = f"{self._dev_id}_{signal_key}_sensor"
        self._attr_name = name or f"Счётчик {signal_key}"

        device_class, unit = None, None
        for prefix, profile in GRAPH_METER_PROFILES.items():
            if signal_key.startswith(prefix):
                device_class, unit = profile
                break
        self._attr_device_class = device_class
        self._attr_native_unit_of_measurement = unit
        self._attr_state_class = SensorStateClass.TOTAL_INCREASING

    @property
    def native_value(self) -> float | None:
        return _as_float(self._signals.get(self._signal_key))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"signal": self._signal_key, "source": "cloud"}


class UjinIpSensor(UjinEntity, SensorEntity):
    """Diagnostic sensor: local IP address of the device."""

    _attr_name = "IP-адрес"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_icon = "mdi:ip-network"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_ip"

    @property
    def native_value(self) -> str | None:
        value = self._signals.get(IP_ADDRESS_KEY)
        if value:
            return str(value).strip()
        return None


class UjinTransportSensor(UjinEntity, SensorEntity):
    """Diagnostic sensor: which transport currently serves this device."""

    _attr_name = "Transport Mode"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_icon = "mdi:swap-horizontal"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_transport"

    @property
    def available(self) -> bool:
        return True

    @property
    def native_value(self) -> str:
        return {"local": "Local", "cloud": "Cloud"}.get(self._transport, self._transport)


class UjinRegulatorStateSensor(UjinEntity, SensorEntity):
    """Diagnostic sensor mirroring the Ujin app regulator-state screen."""

    _attr_name = "Состояние регулятора"
    _attr_translation_key = "regulator_state"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = list(REGULATOR_STATE_OPTIONS)
    _attr_icon = "mdi:thermostat-auto"

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_treg_err"

    @property
    def native_value(self) -> str | None:
        try:
            code = int(self._signals.get(TREG_ERR_KEY))
        except (TypeError, ValueError):
            return None
        return _REGULATOR_STATE_MAP.get(code)


class UjinHeatingSensor(UjinEntity, SensorEntity):
    _attr_name = "Нагрев"
    _attr_translation_key = "heating_active"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = list(HEATING_STATE_OPTIONS)
    _attr_icon = "mdi:radiator"
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator, dev, hub, entry_id: str) -> None:
        super().__init__(coordinator, dev, hub, entry_id)
        self._attr_unique_id = f"{self._dev_id}_rele_t_heat"

    @property
    def native_value(self) -> str:
        return "heating" if value_is_on(self._signals.get(RELE_T_KEY, 0)) else "idle"
