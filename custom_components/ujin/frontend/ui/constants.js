// ui/constants.js

export const TYPES = [
  "sensor", "binary_sensor", "switch", "light", "valve", "climate",
  "button", "select", "number", "text", "cover", "fan", "humidifier",
  "lock", "media_player", "vacuum", "water_heater", "siren", "update", "event"
];

export const CATEGORIES = ["main", "config", "diagnostic"];

export const DEVICE_CLASSES = [
  "",
  "apparent_power", "aqi", "area", "atmospheric_pressure", "battery",
  "blood_glucose_concentration", "carbon_dioxide", "carbon_monoxide",
  "conductivity", "current", "data_rate", "data_size", "date", "distance",
  "duration", "energy", "energy_storage", "enum", "frequency", "gas",
  "humidity", "illuminance", "irradiance", "moisture", "monetary",
  "nitrogen_dioxide", "nitrogen_monoxide", "nitrous_oxide", "ozone",
  "pm1", "pm10", "pm25", "power", "power_factor", "precipitation",
  "precipitation_intensity", "pressure", "reactive_energy", "reactive_power",
  "signal_strength", "sound_pressure", "speed", "sulphur_dioxide",
  "temperature", "timestamp", "volatile_organic_compounds",
  "volatile_organic_compounds_parts", "voltage", "volume", "volume_flow_rate",
  "volume_storage", "water", "weight", "wind_direction", "wind_speed",
  "battery_charging", "cold", "connectivity", "door", "garage_door", "heat",
  "light", "lock", "motion", "moving", "occupancy", "opening", "plug",
  "presence", "problem", "running", "safety", "smoke", "sound", "tamper",
  "update", "vibration", "window",
  "awning", "blind", "curtain", "damper", "garage", "gate", "shade",
  "shutter", "valve"
];

export const UNITS = [
  "°C", "°F", "K", "%",
  "W", "kW", "MW", "mW", "Wh", "kWh", "MWh", "mWh", "GJ", "MJ",
  "VA", "kVA", "var", "kvar",
  "A", "mA", "µA", "V", "mV", "kV", "Ω", "kΩ", "MΩ",
  "Hz", "kHz", "MHz", "GHz", "rpm",
  "Pa", "hPa", "kPa", "MPa", "bar", "mbar", "psi", "mmHg", "inHg", "atm",
  "lx", "lm", "cd", "W/m²",
  "ppm", "ppb", "µg/m³", "mg/m³", "g/m³",
  "dBm", "dB", "dBi",
  "m/s", "km/h", "mph", "kn",
  "mm", "cm", "m", "km", "in", "ft", "yd", "mi", "mil", "µm", "nm",
  "m²", "cm²", "km²", "ft²", "ha", "ac",
  "L", "mL", "m³", "cm³", "ft³", "gal", "fl oz",
  "g", "kg", "mg", "µg", "t", "lb", "oz",
  "µs", "ms", "s", "min", "h", "d", "wk",
  "bit", "kbit", "Mbit", "Gbit", "B", "kB", "MB", "GB", "TB",
  "m³/h", "L/min", "L/h", "gal/min",
  "°", "rad", "pH", "ct"
];

export const STATE_CLASSES = ["", "MEASUREMENT", "TOTAL", "TOTAL_INCREASING"];

export const TYPE_TO_DOMAIN = {
  sensor: "sensor",
  binary_sensor: "binary_sensor",
  switch: "switch",
  light: "light",
  valve: "valve",
  climate: "climate",
  button: "button",
  select: "select",
  number: "number",
  text: "text",
  cover: "cover",
  fan: "fan",
  humidifier: "humidifier",
  lock: "lock",
  media_player: "media_player",
  vacuum: "vacuum",
  water_heater: "water_heater",
  siren: "siren",
  update: "update",
  event: "event"
};

export const SEC_TO_DOMAIN = {
  sensors: "sensor",
  switches: "switch",
  binary_sensors: "binary_sensor",
  lights: "light",
  valves: "valve",
  climate: "climate",
  buttons: "button",
  selects: "select",
  numbers: "number",
  texts: "text",
  covers: "cover"
};

// Допустимые device_class по типам (нижний регистр, как в HA).
// Пустой список — device_class для платформы не применяется.
export const DEVICE_CLASSES_BY_TYPE = {
  sensor: [
    "", "apparent_power", "aqi", "area", "atmospheric_pressure", "battery",
    "blood_glucose_concentration", "carbon_dioxide", "carbon_monoxide",
    "conductivity", "current", "data_rate", "data_size", "date", "distance",
    "duration", "energy", "energy_storage", "enum", "frequency", "gas",
    "humidity", "illuminance", "irradiance", "moisture", "monetary",
    "nitrogen_dioxide", "nitrogen_monoxide", "nitrous_oxide", "ozone",
    "pm1", "pm10", "pm25", "power", "power_factor", "precipitation",
    "precipitation_intensity", "pressure", "reactive_energy", "reactive_power",
    "signal_strength", "sound_pressure", "speed", "sulphur_dioxide",
    "temperature", "timestamp", "volatile_organic_compounds",
    "volatile_organic_compounds_parts", "voltage", "volume", "volume_flow_rate",
    "volume_storage", "water", "weight", "wind_direction", "wind_speed",
  ],
  binary_sensor: [
    "", "battery", "battery_charging", "cold", "connectivity", "door",
    "garage_door", "gas", "heat", "light", "lock", "moisture", "motion",
    "moving", "occupancy", "opening", "plug", "power", "presence", "problem",
    "running", "safety", "smoke", "sound", "tamper", "update", "vibration",
    "window",
  ],
  switch: [""],
  light: [""],
  valve: ["", "water", "gas"],
  climate: [""],
  button: [""],
  select: [""],
  number: [""],
  text: [""],
  cover: [
    "", "awning", "blind", "curtain", "damper", "door", "garage",
    "garage_door", "gate", "shade", "shutter", "window",
  ],
};

export function deviceClassesForType(type) {
  const arr = DEVICE_CLASSES_BY_TYPE[type];
  if (Array.isArray(arr)) return arr;
  return [""];
}

export function isDeviceClassAllowed(type, value) {
  const v = String(value || "").toLowerCase();
  if (!v) return true;
  const arr = deviceClassesForType(type);
  return arr.includes(v);
}

export const TYPE_FIELDS = {
  sensor: [
    "signal", "name", "name_key", "category", "icon",
    "device_class", "unit", "state_class", "value_map",
    "text", "timestamp", "utc", "enabled_by", "cloud",
  ],
  binary_sensor: [
    "signal", "name", "name_key", "category", "icon",
    "device_class", "value_map", "reset_after", "enabled_by", "inverted_by", "cloud",
  ],
  switch: [
    "signal", "name", "name_key", "category", "icon",
    "inverted_by", "enabled_by", "cloud",
  ],
  light: [
    "signal", "name", "name_key", "category", "icon",
    "brightness_max_key", "cloud",
  ],
  valve: [
    "signal", "name", "name_key", "category", "icon",
    "alarm_key", "inverted_by", "cloud",
  ],
  number: [
    "signal", "name", "name_key", "category", "icon",
    "min", "max", "step", "cloud",
  ],
  select: [
    "signal", "name", "name_key", "category", "icon",
    "options", "cloud",
  ],
  button: [
    "signal", "name", "name_key", "category", "icon", "cloud",
  ],
  climate: [
    "signal", "name", "name_key", "category", "icon",
    "features", "cloud",
  ],
  text: [
    "signal", "name", "name_key", "category", "icon", "cloud",
  ],
  cover: [
    "signal", "name", "name_key", "category", "icon", "cloud",
  ],
};