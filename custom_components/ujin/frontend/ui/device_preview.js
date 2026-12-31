// ui/device_preview.js
//
// Предпросмотр сущностей устройства «как в Home Assistant».
// Показывает всё, что есть у устройства (base + все версии, объединение по signal).
// Значения — из инбокса, с преобразованиями как в интеграции.
// enabled_by: если инбокс есть — строго как в интеграции (нет/0 → скрыть);
//             если инбокса нет — не фильтруем.
// disabled: true — скрываем (в HA сущность не создаётся).
// light: если reg-dmx-a1/a2 = 0 (диммирование выключено) — как switch (тумблер), иначе слайдер.
// binary_sensor: человекочитаемое состояние по device_class.
// Иконка: из шаблона (tpl.icon), иначе по device_class/type.

import { esc, getTranslation } from "./helpers.js";

const DOMAIN_BY_SECTION = {
  sensors: "sensor",
  binary_sensors: "binary_sensor",
  switches: "switch",
  lights: "light",
  numbers: "number",
  selects: "select",
  buttons: "button",
  valves: "valve",
  climate: "climate",
  covers: "cover",
  meters: "sensor",
};

const SECTIONS_ORDER = [
  "switches", "lights", "numbers", "selects", "buttons", "valves", "climate", "covers",
  "sensors", "binary_sensors", "meters",
];

const GROUP_TITLES = {
  control: "Управление",
  sensors: "Сенсоры",
  config: "Настройки",
  diagnostic: "Диагностика",
};

const GROUP_ORDER = ["control", "sensors", "config", "diagnostic"];

function _defaultIcon(type, deviceClass, signal) {
  const t = String(type || "");
  const dc = String(deviceClass || "").toLowerCase();
  const sig = String(signal || "").toLowerCase();

  if (dc === "temperature") return "mdi:thermometer";
  if (dc === "humidity") return "mdi:water-percent";
  if (dc === "illuminance") return "mdi:brightness-5";
  if (dc === "signal_strength") return "mdi:signal";
  if (dc === "battery") return "mdi:battery";
  if (dc === "power") return "mdi:flash";
  if (dc === "current") return "mdi:current-ac";
  if (dc === "voltage") return "mdi:sine-wave";
  if (dc === "carbon_dioxide") return "mdi:molecule-co2";
  if (dc === "pressure") return "mdi:gauge";
  if (dc === "moisture") return "mdi:water-alert";
  if (dc === "motion") return "mdi:motion-sensor";
  if (dc === "window") return "mdi:window-closed-variant";
  if (dc === "opening") return "mdi:valve";
  if (dc === "problem") return "mdi:alert-circle-outline";
  if (dc === "sound_pressure") return "mdi:volume-high";
  if (dc === "timestamp") return "mdi:clock-outline";
  if (dc === "update") return "mdi:package-up";
  if (dc === "connectivity") return "mdi:lan-connect";
  if (dc === "lock") return "mdi:lock";
  if (dc === "door" || dc === "garage_door") return "mdi:door";
  if (dc === "plug") return "mdi:power-plug";
  if (dc === "running") return "mdi:play";
  if (dc === "safety") return "mdi:shield-check";
  if (dc === "smoke") return "mdi:smoke-detector";
  if (dc === "sound") return "mdi:volume-high";
  if (dc === "tamper") return "mdi:shield-alert";
  if (dc === "vibration") return "mdi:vibrate";
  if (dc === "gas") return "mdi:gas-cylinder";
  if (dc === "cold") return "mdi:snowflake";
  if (dc === "heat") return "mdi:fire";
  if (dc === "light") return "mdi:brightness-6";

  if (t === "sensor" || t === "meter") return "mdi:eye";
  if (t === "binary_sensor") return "mdi:checkbox-marked-circle-outline";
  if (t === "switch") return "mdi:toggle-switch";
  if (t === "light") return "mdi:lightbulb";
  if (t === "valve") return "mdi:valve";
  if (t === "climate") return "mdi:thermostat";
  if (t === "button") return "mdi:gesture-tap-button";
  if (t === "select") return "mdi:format-list-bulleted";
  if (t === "number") return "mdi:ray-vertex";
  if (t === "cover") return "mdi:window-shutter";

  if (sig.includes("pir")) return "mdi:motion-sensor";
  if (sig.includes("leak") || sig.includes("alarm")) return "mdi:water-alert";
  if (sig.includes("push")) return "mdi:gesture-tap-button";
  if (sig.includes("rele")) return "mdi:electric-switch";
  if (sig.includes("lamp")) return "mdi:lightbulb";

  return "mdi:entity";
}

function _resolveIcon(tpl, type, sec) {
  if (tpl.icon) return tpl.icon;
  return _defaultIcon(type || DOMAIN_BY_SECTION[sec], tpl.device_class, tpl.signal);
}

function _valueIsOn(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (["1", "on", "true", "yes", "open"].includes(s)) return true;
  if (["0", "off", "false", "no", "closed", ""].includes(s)) return false;
  const n = Number(s);
  if (!isNaN(n)) return n !== 0;
  return null;
}

function _asFloat(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function _lookupSignal(data, signal) {
  if (!data || typeof data !== "object" || !signal) return undefined;
  if (Object.prototype.hasOwnProperty.call(data, signal)) return data[signal];
  if (String(signal).includes(".")) {
    const parts = String(signal).split(".");
    let cur = data;
    for (const p of parts) {
      if (cur && typeof cur === "object" && Object.prototype.hasOwnProperty.call(cur, p)) {
        cur = cur[p];
      } else {
        return undefined;
      }
    }
    return cur;
  }
  return undefined;
}

function _isZeroOrMissing(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === "number") return Math.trunc(v) === 0;
  const s = String(v).trim().toLowerCase();
  if (["0", "", "false", "off", "no"].includes(s)) return true;
  const n = Number(s);
  if (!isNaN(n)) return Math.trunc(n) === 0;
  return false;
}

const _EPOCH_MS_LIMIT = 4102444800.0;

function _parseTimestamp(value) {
  if (value === null || value === undefined) return null;
  let v = value;
  if (typeof v === "string") {
    const s = v.trim();
    if (!s) return null;
    const n = Number(s);
    if (!isNaN(n)) {
      v = n;
    } else {
      const d = new Date(s);
      if (isNaN(d.getTime())) return null;
      return d;
    }
  }
  if (typeof v === "boolean") return null;
  const ts = Number(v);
  if (isNaN(ts) || ts <= 0) return null;
  let sec = ts;
  if (ts > _EPOCH_MS_LIMIT) sec = ts / 1000.0;
  const d = new Date(sec * 1000);
  if (isNaN(d.getTime())) return null;
  return d;
}

function _formatHhMmSs(value, offsetMinutes) {
  const d = _parseTimestamp(value);
  if (!d) return null;
  let dt = new Date(d.getTime());
  if (offsetMinutes !== null && offsetMinutes !== undefined) {
    const n = Number(offsetMinutes);
    if (!isNaN(n)) dt = new Date(dt.getTime() - n * 60000);
  }
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const ss = String(dt.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function _resolveUtcOffset(tpl, data) {
  const raw = tpl.utc;
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "boolean") return null;
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") return _lookupSignal(data, raw);
  return null;
}

function _sensorDisplayValue(tpl, raw, data) {
  if (raw === undefined || raw === null) return { value: "—", unit: tpl.unit || "" };

  const isTs = !!tpl.timestamp || String(tpl.device_class || "").toLowerCase() === "timestamp";
  if (isTs) {
    const offset = _resolveUtcOffset(tpl, data);
    if (tpl.text) {
      const s = _formatHhMmSs(raw, offset);
      return { value: s || "—", unit: "" };
    }
    const d = _parseTimestamp(raw);
    if (!d) return { value: String(raw), unit: "" };
    return { value: d.toLocaleString(), unit: "" };
  }

  if (tpl.text) {
    return { value: String(raw), unit: tpl.unit || "" };
  }

  if (tpl.value_map && typeof tpl.value_map === "object") {
    const key = String(raw);
    if (tpl.value_map[key] !== undefined) {
      return { value: String(tpl.value_map[key]), unit: "" };
    }
    const n = _asFloat(raw);
    if (n !== null && tpl.value_map[String(n)] !== undefined) {
      return { value: String(tpl.value_map[String(n)]), unit: "" };
    }
  }

  const n = _asFloat(raw);
  return { value: n !== null ? String(n) : String(raw), unit: tpl.unit || "" };
}

function _binaryStateLabel(deviceClass, on) {
  if (on === null) return "—";
  const dc = String(deviceClass || "").toLowerCase();

  if (dc === "moisture") return on ? "Протечка" : "Нет протечки";
  if (dc === "motion") return on ? "Обнаружено" : "Не обнаружено";

  const map = {
    update: ["Нет обновлений", "Доступно обновление"],
    problem: ["Нет проблем", "Проблема"],
    moving: ["Неподвижно", "Движется"],
    occupancy: ["Свободно", "Занято"],
    presence: ["Нет", "Присутствие"],
    window: ["Закрыто", "Открыто"],
    door: ["Закрыто", "Открыто"],
    garage_door: ["Закрыто", "Открыто"],
    opening: ["Закрыто", "Открыто"],
    connectivity: ["Отключено", "Подключено"],
    battery: ["Норма", "Низкий заряд"],
    battery_charging: ["Не заряжается", "Заряжается"],
    lock: ["Разблокировано", "Заблокировано"],
    plug: ["Отключено", "Подключено"],
    power: ["Нет питания", "Питание есть"],
    running: ["Не работает", "Работает"],
    safety: ["Безопасно", "Опасно"],
    smoke: ["Нет дыма", "Дым"],
    sound: ["Тихо", "Звук"],
    tamper: ["Норма", "Вскрытие"],
    vibration: ["Нет вибрации", "Вибрация"],
    cold: ["Норма", "Холодно"],
    heat: ["Норма", "Жарко"],
    light: ["Темно", "Светло"],
    gas: ["Нет газа", "Газ"],
  };

  if (map[dc]) return on ? map[dc][1] : map[dc][0];
  return on ? "Включено" : "Выключено";
}

function _resolveList(templates, lst) {
  const out = [];
  if (!Array.isArray(lst)) return out;
  for (const item of lst) {
    if (typeof item === "string") {
      const tpl = templates[item];
      if (tpl && typeof tpl === "object") out.push({ ...tpl, __ref: item });
    } else if (item && typeof item === "object") {
      out.push(item);
    }
  }
  return out;
}

function _mergeList(baseList, verList) {
  if (!verList || verList.length === 0) return baseList;
  const verBySig = new Map();
  for (const d of verList) {
    if (d && d.signal) verBySig.set(d.signal, d);
  }
  const out = [];
  const seen = new Set();
  for (const b of baseList) {
    if (!b.signal) continue;
    if (verBySig.has(b.signal)) {
      out.push({ ...b, ...verBySig.get(b.signal) });
      seen.add(b.signal);
    } else {
      out.push(b);
    }
  }
  for (const v of verList) {
    if (v && v.signal && !seen.has(v.signal)) out.push(v);
  }
  return out;
}

function buildDevicePreview(host, devKey) {
  const dev = host.manifest?.[devKey];
  if (!dev) return { sections: [] };

  const base = (dev.base && typeof dev.base === "object") ? dev.base : {};
  const versions = (dev.versions && typeof dev.versions === "object") ? dev.versions : {};
  const templates = host.manifest._templates || {};

  const sections = [];
  for (const sec of SECTIONS_ORDER) {
    let merged = _resolveList(templates, base[sec]);
    for (const vid of Object.keys(versions)) {
      const vbody = versions[vid];
      if (!vbody || typeof vbody !== "object") continue;
      const vlist = _resolveList(templates, vbody[sec]);
      if (vlist.length) merged = _mergeList(merged, vlist);
    }
    merged = merged.filter(x => x && x.signal);
    if (merged.length) sections.push({ sec, items: merged });
  }
  return { sections };
}

function _resolveDisplayName(host, tpl, domain) {
  if (tpl.name) return tpl.name;
  if (tpl.name_key) {
    const ru = getTranslation(host, domain, tpl.name_key, "ru");
    if (ru) return ru;
    const en = getTranslation(host, domain, tpl.name_key, "en");
    if (en) return en;
    return tpl.name_key;
  }
  return tpl.signal || "—";
}

function _toggleHtml(on) {
  const bg = on ? "#1a6fd4" : "#cbd5e1";
  const left = on ? "18px" : "2px";
  return `
    <span style="display:inline-flex; width:36px; height:20px; border-radius:999px; background:${bg}; position:relative; flex-shrink:0;">
      <span style="position:absolute; top:2px; left:${left}; width:16px; height:16px; border-radius:50%; background:#fff;"></span>
    </span>
  `;
}

function _sliderHtml(pct, label) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return `
    <span style="display:inline-flex; align-items:center; gap:8px; flex-shrink:0;">
      <span style="width:90px; height:6px; border-radius:999px; background:#e2e8f0; position:relative; display:inline-block;">
        <span style="position:absolute; left:calc(${p}% - 7px); top:-4px; width:14px; height:14px; border-radius:50%; background:#1a6fd4;"></span>
      </span>
      <span style="font-size:12px; color:#5c6b7a; min-width:36px; text-align:right;">${esc(String(label))}</span>
    </span>
  `;
}

function _lightDimmingEnabled(tpl, inboxData) {
  const sig = tpl.signal || "";
  let regKey = null;
  if (sig === "lamp_a1") regKey = "reg-dmx-a1";
  else if (sig === "lamp_a2") regKey = "reg-dmx-a2";
  if (!regKey) return true;
  const v = _lookupSignal(inboxData, regKey);
  if (v === undefined || v === null) return true;
  const n = _asFloat(v);
  return n !== null ? n > 0 : true;
}

function _haRow(host, tpl, sec, inboxData) {
  const type = tpl.type || DOMAIN_BY_SECTION[sec] || "";
  const domain = DOMAIN_BY_SECTION[sec] || type;
  const name = _resolveDisplayName(host, tpl, domain);
  const icon = _resolveIcon(tpl, type, sec);
  const raw = _lookupSignal(inboxData, tpl.signal || "");

  const iconHtml = `<ha-icon icon="${esc(icon)}" style="--mdc-icon-size:20px; color:#1a6fd4; flex-shrink:0;"></ha-icon>`;
  const nameHtml = `<span style="flex:1; min-width:0; font-size:13px; color:#1c2733; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(name)}</span>`;

  let right = "";

  if (type === "sensor" || sec === "meters") {
    const { value, unit } = _sensorDisplayValue(tpl, raw, inboxData);
    right = `<span style="font-size:13px; color:#5c6b7a; white-space:nowrap;">${esc(value)}${unit ? " " + esc(unit) : ""}</span>`;
  } else if (type === "binary_sensor") {
    const on = _valueIsOn(raw);
    const text = _binaryStateLabel(tpl.device_class, on);
    right = `<span style="font-size:13px; color:#5c6b7a; white-space:nowrap;">${esc(text)}</span>`;
  } else if (type === "switch") {
    let on = _valueIsOn(raw) === true;
    const inv = tpl.inverted_by ? _valueIsOn(_lookupSignal(inboxData, tpl.inverted_by)) === true : false;
    if (inv) on = !on;
    right = _toggleHtml(on);
  } else if (type === "button") {
    right = `<span style="font-size:12px; color:#1a6fd4; border:1px solid #1a6fd4; border-radius:6px; padding:2px 8px;">Нажать</span>`;
  } else if (type === "light") {
    const dimming = _lightDimmingEnabled(tpl, inboxData);
    const maxKey = tpl.brightness_max_key;
    let maxVal = 255;
    if (maxKey) {
      const mv = _asFloat(_lookupSignal(inboxData, maxKey));
      if (mv && mv > 0) maxVal = mv;
    }
    const val = _asFloat(raw);
    if (!dimming) {
      right = _toggleHtml(val !== null && val > 0);
    } else {
      const pct = (val !== null && maxVal > 0) ? Math.max(0, Math.min(100, Math.round((val / maxVal) * 100))) : 0;
      right = _sliderHtml(pct, val === null ? "—" : `${Math.round(pct)}%`);
    }
  } else if (type === "number") {
    const val = _asFloat(raw);
    const mn = _asFloat(tpl.min) ?? 0;
    const mx = _asFloat(tpl.max) ?? 100;
    const pct = (val !== null && mx > mn) ? Math.max(0, Math.min(100, Math.round(((val - mn) / (mx - mn)) * 100))) : 0;
    right = _sliderHtml(pct, val === null ? "—" : String(val));
  } else if (type === "select") {
    const opts = Array.isArray(tpl.options) ? tpl.options : [];
    let label = "—";
    if (raw !== undefined && raw !== null) {
      const found = opts.find(o => String(o.value) === String(raw));
      label = found ? String(found.label ?? found.value) : String(raw);
    } else if (opts.length) {
      label = String(opts[0].label ?? opts[0].value ?? "—");
    }
    right = `<select disabled style="max-width:150px; padding:2px 4px; border:1px solid #d7dde3; border-radius:6px; font:inherit; font-size:12px; background:#fff;"><option>${esc(label)}</option></select>`;
  } else if (type === "valve") {
    const on = _valueIsOn(raw);
    const inv = tpl.inverted_by ? _valueIsOn(_lookupSignal(inboxData, tpl.inverted_by)) === true : false;
    let closed = on === null ? null : !on;
    if (closed !== null && inv) closed = !closed;
    const text = closed === null ? "—" : (closed ? "Закрыт" : "Открыт");
    right = `<span style="font-size:13px; color:#5c6b7a;">${esc(text)}</span>`;
  } else if (type === "climate") {
    const f = tpl.features || {};
    const targetSig = f.target || tpl.signal;
    const target = _asFloat(_lookupSignal(inboxData, targetSig));
    let current = null;
    if (Array.isArray(f.current) && f.current.length) {
      current = _asFloat(_lookupSignal(inboxData, f.current[0]));
    }
    right = `<span style="font-size:13px; color:#5c6b7a; white-space:nowrap;">${target !== null ? esc(String(target)) + " °C" : "— °C"}${current !== null ? " / " + esc(String(current)) + " °C" : ""}</span>`;
  } else if (type === "cover") {
    const posSig = tpl.position_signal;
    const posMax = _asFloat(tpl.position_max) ?? 100;
    const posVal = posSig ? _asFloat(_lookupSignal(inboxData, posSig)) : null;
    const pct = posVal !== null ? Math.max(0, Math.min(100, Math.round((posVal / (posMax > 0 ? posMax : 100)) * 100))) : null;
    right = `<span style="font-size:13px; color:#5c6b7a;">${pct !== null ? pct + "%" : "—"}</span>`;
  } else {
    right = `<span style="font-size:13px; color:#5c6b7a;">—</span>`;
  }

  return `
    <div style="display:flex; align-items:center; gap:10px; padding:8px 4px; border-bottom:1px solid #eef2f6;">
      ${iconHtml}
      ${nameHtml}
      ${right}
    </div>
  `;
}

function _groupFor(tpl, sec) {
  const cat = tpl.category || "main";
  if (cat === "config") return "config";
  if (cat === "diagnostic") return "diagnostic";
  const t = tpl.type || DOMAIN_BY_SECTION[sec] || "";
  if (["switch", "light", "number", "select", "button", "valve", "climate", "cover"].includes(t)) return "control";
  return "sensors";
}

export function renderDevicePreview(host, devKey, dev) {
  const { sections } = buildDevicePreview(host, devKey);
  if (sections.length === 0) {
    return `<div class="hint">Нет сущностей для предпросмотра.</div>`;
  }

  const inboxData = host._inboxDataForDevice ? host._inboxDataForDevice(devKey, dev) : {};
  const hasInbox = inboxData && Object.keys(inboxData).length > 0;

  const groups = { control: [], sensors: [], config: [], diagnostic: [] };
  for (const { sec, items } of sections) {
    for (const tpl of items) {
      if (tpl.disabled) continue;

      if (tpl.enabled_by && hasInbox) {
        const val = _lookupSignal(inboxData, tpl.enabled_by);
        if (_isZeroOrMissing(val)) continue;
      }

      const g = _groupFor(tpl, sec);
      groups[g].push({ sec, tpl });
    }
  }

  const total = Object.values(groups).reduce((n, l) => n + l.length, 0);
  if (total === 0) {
    return `<div class="hint">Нет сущностей для предпросмотра.</div>`;
  }

  let html = "";
  for (const g of GROUP_ORDER) {
    const list = groups[g];
    if (!list || list.length === 0) continue;
    html += `
      <div style="margin-top:12px;">
        <div style="font-size:13px; font-weight:600; color:#1a6fd4; margin-bottom:4px;">${esc(GROUP_TITLES[g])}</div>
        <div style="border:1px solid #d7dde3; border-radius:10px; background:#fff; padding:4px 10px;">
          ${list.map(({ sec, tpl }) => _haRow(host, tpl, sec, inboxData)).join("")}
        </div>
      </div>
    `;
  }
  return html;
}