// ui/signal_hints.js
//
// База известных сигналов: описание -> тип, класс, единица, категория, название, описание.
// Дополняется/удаляется из редактора (вкладка «База ключей» и форма шаблона).

export const SIGNAL_HINTS = {
  "term": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Температура воздуха",
    description: "Температура воздуха с датчика устройства."
  },
  "term-sex": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Температура пола",
    description: "Температура внешнего/полового датчика."
  },
  "treg-air": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Температура воздуха",
    description: "Температура воздуха терморегулятора."
  },
  "treg-air-target": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Целевая температура",
    description: "Уставка терморегулятора."
  },
  "treg": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Целевая температура",
    description: "Уставка терморегулятора."
  },
  "hum": {
    type: "sensor",
    device_class: "humidity",
    unit: "%",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Влажность",
    description: "Относительная влажность воздуха."
  },
  "lux": {
    type: "sensor",
    device_class: "illuminance",
    unit: "lx",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Освещённость",
    description: "Уровень освещённости."
  },
  "co2": {
    type: "sensor",
    device_class: "carbon_dioxide",
    unit: "ppm",
    state_class: "MEASUREMENT",
    category: "main",
    name: "CO₂",
    description: "Концентрация углекислого газа."
  },
  "tvoc": {
    type: "sensor",
    state_class: "MEASUREMENT",
    category: "main",
    name: "TVOC",
    description: "Летучие органические соединения."
  },
  "air-pressure": {
    type: "sensor",
    device_class: "pressure",
    unit: "Pa",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Давление",
    description: "Атмосферное давление."
  },
  "air-iaq": {
    type: "sensor",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Качество воздуха",
    description: "Индекс качества воздуха (IAQ)."
  },
  "rssi": {
    type: "sensor",
    device_class: "signal_strength",
    unit: "dBm",
    state_class: "MEASUREMENT",
    category: "diagnostic",
    name: "Уровень сигнала",
    description: "Уровень радиосигнала."
  },
  "lqi": {
    type: "sensor",
    unit: "dB",
    state_class: "MEASUREMENT",
    category: "diagnostic",
    name: "Качество связи",
    description: "Качество связи Zigbee."
  },
  "noise-db": {
    type: "sensor",
    device_class: "sound_pressure",
    unit: "dB",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Уровень шума",
    description: "Уровень шума с микрофона."
  },
  "bat-level": {
    type: "sensor",
    device_class: "battery",
    unit: "%",
    category: "diagnostic",
    name: "Заряд батареи",
    description: "Уровень заряда батареи."
  },
  "power": {
    type: "sensor",
    device_class: "power",
    unit: "W",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Мощность",
    description: "Потребляемая мощность."
  },
  "current": {
    type: "sensor",
    device_class: "current",
    unit: "A",
    state_class: "MEASUREMENT",
    category: "main",
    name: "Ток",
    description: "Сила тока."
  },
  "pwr-ac-in": {
    type: "sensor",
    device_class: "voltage",
    unit: "V",
    state_class: "MEASUREMENT",
    category: "diagnostic",
    name: "Входное напряжение",
    description: "Напряжение питания."
  },
  "brd-term": {
    type: "sensor",
    device_class: "temperature",
    unit: "°C",
    state_class: "MEASUREMENT",
    category: "diagnostic",
    name: "Температура платы",
    description: "Температура платы устройства."
  },
  "pir": {
    type: "binary_sensor",
    device_class: "motion",
    category: "main",
    name: "Движение",
    description: "Датчик движения."
  },
  "wnd_det": {
    type: "binary_sensor",
    device_class: "window",
    category: "diagnostic",
    name: "Окно открыто",
    description: "Детектор открытия окна."
  },
  "wnd_alarm": {
    type: "binary_sensor",
    device_class: "problem",
    category: "diagnostic",
    name: "Тревога окна",
    description: "Тревога по окну."
  },
  "vlv_det": {
    type: "binary_sensor",
    device_class: "opening",
    category: "diagnostic",
    name: "Клапан",
    description: "Детектор клапана."
  },
  "vlv_alarm": {
    type: "binary_sensor",
    device_class: "problem",
    category: "diagnostic",
    name: "Тревога клапана",
    description: "Тревога по клапану."
  },
  "alarm": {
    type: "binary_sensor",
    device_class: "moisture",
    category: "main",
    name: "Тревога",
    description: "Сигнал тревоги."
  },
  "int-sen": {
    type: "binary_sensor",
    device_class: "moisture",
    category: "main",
    name: "Датчик протечки",
    description: "Датчик протечки."
  },
  "in1": {
    type: "binary_sensor",
    category: "main",
    name: "Вход 1",
    description: "Дискретный вход 1."
  },
  "in2": {
    type: "binary_sensor",
    category: "main",
    name: "Вход 2",
    description: "Дискретный вход 2."
  },
  "push-t1": {
    type: "binary_sensor",
    category: "main",
    name: "Нажатие кнопки 1",
    description: "Нажатие кнопки 1."
  },
  "push-t2": {
    type: "binary_sensor",
    category: "main",
    name: "Нажатие кнопки 2",
    description: "Нажатие кнопки 2."
  },
  "rele1": {
    type: "switch",
    category: "main",
    name: "Реле 1",
    description: "Реле 1."
  },
  "rele2": {
    type: "switch",
    category: "main",
    name: "Реле 2",
    description: "Реле 2."
  },
  "rele-w": {
    type: "valve",
    category: "main",
    name: "Кран",
    description: "Управление краном."
  },
  "lamp_a1": {
    type: "light",
    category: "main",
    name: "Канал освещения 1",
    description: "Канал освещения 1."
  },
  "lamp_a2": {
    type: "light",
    category: "main",
    name: "Канал освещения 2",
    description: "Канал освещения 2."
  },
  "kid-bl": {
    type: "switch",
    category: "config",
    name: "Блокировка от детей",
    description: "Блокировка от детей."
  },
  "en-bz": {
    type: "switch",
    category: "config",
    name: "Зуммер",
    description: "Звуковой сигнал."
  },
  "led-bright": {
    type: "number",
    category: "config",
    name: "Яркость индикатора",
    description: "Яркость индикатора."
  },
  "pir-sen": {
    type: "select",
    category: "config",
    name: "Чувствительность PIR",
    description: "Чувствительность датчика движения."
  },
  "tps1": {
    type: "select",
    category: "config",
    name: "Тип выключателя 1",
    description: "Тип выключателя 1."
  },
  "tps2": {
    type: "select",
    category: "config",
    name: "Тип выключателя 2",
    description: "Тип выключателя 2."
  },
  "ring-sense": {
    type: "select",
    category: "config",
    name: "Чувствительность кнопок",
    description: "Чувствительность кнопок."
  },
  "sys_mode": {
    type: "sensor",
    category: "main",
    name: "Режим работы",
    description: "Режим работы системы."
  },
  "show-you": {
    type: "button",
    category: "config",
    name: "Подать сигнал",
    description: "Кнопка подачи сигнала."
  },
  "time": {
    type: "sensor",
    category: "diagnostic",
    name: "Время устройства",
    description: "Время устройства (unix-секунды)."
  },
  "time-utc": {
    type: "sensor",
    category: "diagnostic",
    name: "Часовой пояс",
    description: "Смещение пояса (минуты)."
  },
  "push-w1": {
    type: "sensor",
    category: "diagnostic",
    name: "Время нажатия кнопки 1",
    description: "Время последнего нажатия кнопки 1."
  },
  "push-w2": {
    type: "sensor",
    category: "diagnostic",
    name: "Время нажатия кнопки 2",
    description: "Время последнего нажатия кнопки 2."
  },
  "pir-time": {
    type: "sensor",
    category: "diagnostic",
    name: "Время движения",
    description: "Время последнего срабатывания датчика движения."
  },
};