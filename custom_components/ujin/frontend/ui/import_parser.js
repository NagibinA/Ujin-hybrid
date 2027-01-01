// ui/import_parser.js

const SERVICE_KEYS = new Set([
  "ver", "ip", "udpp", "n", "token", "hp", "csc", "pan_id",
  "ble-mac", "ble-scan", "hub-mode", "crash-rp", "dl_upd",
  "upd_progress", "alw-rjn", "scen", "tcp-srv", "ext_mod",
  "msensor-sn", "device-name", "_model", "cs", "controller", "m", "serial"
]);

const STRING_CLEAN_RE = /[\u0000-\u001f\u007f]+/g;

export function cleanString(v) {
  if (typeof v !== "string") return v;
  return v.replace(STRING_CLEAN_RE, "").trim();
}

export function cleanObject(obj) {
  if (Array.isArray(obj)) return obj.map(cleanObject);
  if (obj && typeof obj === "object") {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = cleanObject(v);
    return out;
  }
  return cleanString(obj);
}

export function normalizeKey(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export const SIGNAL_HINTS = {
  "term": { type: "sensor", device_class: "temperature", unit: "°C", state_class: "MEASUREMENT", category: "main" },
  "term-sex": { type: "sensor", device_class: "temperature", unit: "°C", state_class: "MEASUREMENT", category: "main" },
  "treg-air": { type: "sensor", device_class: "temperature", unit: "°C", state_class: "MEASUREMENT", category: "main" },
  "hum": { type: "sensor", device_class: "humidity", unit: "%", state_class: "MEASUREMENT", category: "main" },
  "lux": { type: "sensor", device_class: "illuminance", unit: "lx", state_class: "MEASUREMENT", category: "main" },
  "co2": { type: "sensor", device_class: "co2", unit: "ppm", state_class: "MEASUREMENT", category: "main" },
  "tvoc": { type: "sensor", state_class: "MEASUREMENT", category: "main" },
  "air-pressure": { type: "sensor", device_class: "pressure", unit: "Pa", state_class: "MEASUREMENT", category: "main" },
  "air-iaq": { type: "sensor", state_class: "MEASUREMENT", category: "main" },
  "rssi": { type: "sensor", device_class: "signal_strength", unit: "dBm", state_class: "MEASUREMENT", category: "diagnostic" },
  "lqi": { type: "sensor", unit: "dB", state_class: "MEASUREMENT", category: "diagnostic" },
  "noise-db": { type: "sensor", device_class: "signal_strength", unit: "dB", state_class: "MEASUREMENT", category: "main" },
  "bat-level": { type: "sensor", device_class: "battery", unit: "%", category: "diagnostic" },
  "power": { type: "sensor", device_class: "power", unit: "W", state_class: "MEASUREMENT", category: "main" },
  "current": { type: "sensor", device_class: "current", unit: "A", state_class: "MEASUREMENT", category: "main" },
  "pwr-ac-in": { type: "sensor", device_class: "voltage", unit: "V", state_class: "MEASUREMENT", category: "diagnostic" },
  "brd-term": { type: "sensor", device_class: "temperature", unit: "°C", state_class: "MEASUREMENT", category: "diagnostic" },
  "pir": { type: "binary_sensor", device_class: "motion", category: "main" },
  "wnd_det": { type: "binary_sensor", device_class: "window", category: "diagnostic" },
  "wnd_alarm": { type: "binary_sensor", device_class: "problem", category: "diagnostic" },
  "vlv_det": { type: "binary_sensor", device_class: "opening", category: "diagnostic" },
  "vlv_alarm": { type: "binary_sensor", device_class: "problem", category: "diagnostic" },
  "alarm": { type: "binary_sensor", device_class: "moisture", category: "main" },
  "int-sen": { type: "binary_sensor", device_class: "moisture", category: "main" },
  "in1": { type: "binary_sensor", category: "main" },
  "in2": { type: "binary_sensor", category: "main" },
  "push-t1": { type: "binary_sensor", category: "main" },
  "push-t2": { type: "binary_sensor", category: "main" },
  "rele1": { type: "switch", category: "main" },
  "rele2": { type: "switch", category: "main" },
  "rele-w": { type: "valve", category: "main" },
  "lamp_a1": { type: "light", category: "main" },
  "lamp_a2": { type: "light", category: "main" },
  "kid-bl": { type: "switch", category: "config" },
  "en-bz": { type: "switch", category: "config" },
  "led-bright": { type: "number", category: "config" },
  "pir-sen": { type: "select", category: "config" },
  "tps1": { type: "select", category: "config" },
  "tps2": { type: "select", category: "config" },
  "ring-sense": { type: "select", category: "config" },
  "sys_mode": { type: "sensor", category: "main" },
  "show-you": { type: "button", category: "config" }
};

export const KEY_SIGNALS = new Set([
  "ver", "ip", "udpp", "token", "n", "sn", "m", "serial", "controller",
  "device-name", "model", "ble-type", "time-utc", "time",
  "pan_id", "ble-mac", "ble-name", "hub-mode",
]);

export function collectKnownSignals(manifest) {
  const signals = new Map();
  if (manifest && manifest._templates) {
    for (const [key, tpl] of Object.entries(manifest._templates)) {
      if (tpl && tpl.signal && !signals.has(tpl.signal)) {
        signals.set(tpl.signal, key);
      }
    }
  }
  return signals;
}

export function uniqueTemplateKey(manifest, baseKey, signal) {
  const templates = (manifest && manifest._templates) || {};
  const base = String(baseKey || "").trim().toUpperCase();
  if (!base) return null;
  let candidate = base;
  let n = 2;
  while (templates[candidate] && templates[candidate].signal !== signal) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  return candidate;
}

const SECTION_BY_TYPE = {
  sensor: "sensors",
  binary_sensor: "binary_sensors",
  switch: "switches",
  light: "lights",
  valve: "valves",
  climate: "climate",
  button: "buttons",
  select: "selects",
  number: "numbers",
  cover: "covers",
  meter: "meters",
};

function isServiceSignal(signal) {
  if (!signal) return true;
  if (SERVICE_KEYS.has(signal)) return true;
  if (signal.startsWith("ble.") || signal.startsWith("ext_mod.")) return true;
  if (signal.startsWith("z-data.")) return true;
  return false;
}

export function parseInboxFile(fileName, content, manifest) {
  const doc = (content && typeof content === "object") ? content : {};
  const data = (doc.data && typeof doc.data === "object") ? doc.data : {};

  const serial = doc.serial != null ? String(doc.serial) : null;
  const m = doc.m != null ? String(doc.m) : null;
  const controller = doc.controller != null ? String(doc.controller) : null;
  const controllerModel = cleanString(doc.controller_model || "");
  const source = cleanString(doc.source || "");
  const cloudSignalsRaw = Array.isArray(doc.cloud_signals) ? doc.cloud_signals : [];
  const cloudSignals = new Set(cloudSignalsRaw.map(s => cleanString(String(s))));

  const rawModel = cleanString(
    data["device-name"] || doc.model || doc["device-name"] || data["_model"] || ""
  );
  const model = normalizeKey(rawModel);
  const ver = data.ver != null ? String(data.ver) : null;

  const knownSignals = collectKnownSignals(manifest);
  const templates = (manifest && manifest._templates) || {};

  const actions = [];
  const unknownKeys = [];

  for (const [rawKey, rawVal] of Object.entries(data)) {
    const signal = cleanString(rawKey);
    if (isServiceSignal(signal)) continue;
    const value = cleanObject(rawVal);
    const isCloud = cloudSignals.has(signal) || source === "cloud";

    if (knownSignals.has(signal)) {
      const tplKey = knownSignals.get(signal);
      const tpl = templates[tplKey] || {};
      actions.push({
        kind: "known",
        signal, value, tplKey,
        inBase: !!SIGNAL_HINTS[signal],
        role: KEY_SIGNALS.has(signal) ? "key" : undefined,
        cloud: isCloud,
        _section: SECTION_BY_TYPE[tpl.type] || "sensors",
        _version: "base",
      });
      continue;
    }

    const hint = SIGNAL_HINTS[signal] || null;
    if (hint) {
      const baseKey = normalizeKey(signal).toUpperCase();
      const tplKey = uniqueTemplateKey(manifest, baseKey, signal);
      actions.push({
        kind: "create_template",
        signal, value, tplKey,
        spec: hint,
        role: KEY_SIGNALS.has(signal) ? "key" : undefined,
        cloud: isCloud,
        _section: SECTION_BY_TYPE[hint.type] || "sensors",
        _version: "base",
      });
    } else {
      unknownKeys.push({
        signal, value,
        role: KEY_SIGNALS.has(signal) ? "key" : undefined,
        cloud: isCloud,
        _section: "sensors",
        _version: "base",
      });
    }
  }

  return {
    fileName,
    serial, m, controller, controllerModel,
    source,
    cloudSignals: Array.from(cloudSignals),
    model: rawModel,
    modelKey: model || (serial ? `ujin_${serial}` : "ujin_device"),
    ver,
    isChild: !!m,
    actions, unknownKeys,
    raw: doc,
  };
}

// =========================================================================
// Сырой пакет (UDP JSON) → формат инбокса
// =========================================================================

export function isRawPacket(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return false;
  if (Object.prototype.hasOwnProperty.call(doc, "header") ||
      Object.prototype.hasOwnProperty.call(doc, "body")) return true;
  // плоский пакет: есть id + data и нет serial
  if (Object.prototype.hasOwnProperty.call(doc, "id") &&
      Object.prototype.hasOwnProperty.call(doc, "data") &&
      !Object.prototype.hasOwnProperty.call(doc, "serial")) return true;
  return false;
}

export function packetToInbox(doc) {
  if (!doc || typeof doc !== "object") return null;

  const envelope = (doc.header && typeof doc.header === "object") ? doc.header : doc;
  const body = (envelope.body && typeof envelope.body === "object") ? envelope.body : envelope;
  const rawData = (doc.data !== undefined) ? doc.data
    : (envelope.data !== undefined) ? envelope.data
    : (body.data !== undefined) ? body.data : null;

  const serialRaw = body.id ?? envelope.id ?? doc.id;
  if (serialRaw === undefined || serialRaw === null) return null;
  const serial = String(serialRaw);

  const modelRaw = body.devName || body.model || doc.devName || doc.model || "";

  let data = {};
  if (Array.isArray(rawData)) {
    // пакет с массивом sensor_updates: собираем словарь
    for (const item of rawData) {
      if (!item || typeof item !== "object") continue;
      for (const [k, v] of Object.entries(item)) {
        if (k === "sn") continue;
        data[k] = v;
      }
    }
  } else if (rawData && typeof rawData === "object") {
    for (const [k, v] of Object.entries(rawData)) {
      if (k === "token" || k === "n" || k === "uniq_id") continue;
      data[k] = v;
    }
  }

  if (!Object.keys(data).length) return null;

  const meta = {
    serial,
    source: "packet",
  };
  if (modelRaw) meta.model = cleanString(String(modelRaw));
  const token = body.token || envelope.token || doc.token;
  if (token) meta.token = String(token);

  return { meta, data };
}