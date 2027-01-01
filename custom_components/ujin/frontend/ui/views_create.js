// ui/views_create.js
import {
  TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES, TYPE_FIELDS,
  deviceClassesForType
} from "./constants.js";
import {
  esc, renderSelect, collectKnownSignals, renderRefKey, sanitizeKey, mergedFields,
  templateCategoryError, getTranslation
} from "./helpers.js";
import { SIGNAL_HINTS } from "./signal_hints.js";

const SECTIONS = [
  "sensors", "binary_sensors", "switches", "numbers", "selects",
  "buttons", "lights", "valves", "climate", "covers", "meters",
];

const ALL_FIELDS = [
  "signal", "name", "name_key", "category", "icon",
  "device_class", "unit", "state_class",
  "value_map", "options", "features",
  "min", "max", "step",
  "text", "timestamp", "utc", "reset_after",
  "enabled_by", "inverted_by",
  "brightness_max_key", "alarm_key",
  "position_signal", "position_max", "tilt_signal", "tilt_max",
  "cloud", "disabled", "reason",
];

export const createViews = {
  openNewTemplate() {
    this._draft = {
      key: "", type: "sensor", role: "entity", signal: "", name: "", name_key: "",
      category: "", icon: "", device_class: "", unit: "", state_class: "",
      description: "",
      text: false, timestamp: false, utc: "", reset_after: "",
      cloud: false, disabled: false, reason: "",
      enabled_by: "", inverted_by: "", brightness_max_key: "", alarm_key: "",
      position_signal: "", position_max: "", tilt_signal: "", tilt_max: "",
      value_map: {}, options: [], features: {},
      fields: null,
      _target: null,
      _section: "sensors",
      _version: "base",
      _keyTouched: false,
      error: ""
    };
    this.currentView = "new-template";
    this.renderContent();
  },

  openNewTemplateForDevice(devKey, version) {
    this.currentDevice = devKey;
    this.openNewTemplate();
    if (this._draft) {
      this._draft._target = { devKey };
      if (version && (version === "base" || this.manifest[devKey]?.versions?.[version])) {
        this._draft._version = version;
      }
      if (this._draft.signal) {
        this._applySignalHint(this._draft, this._draft.signal, true);
      }
    }
    this.renderContent();
  },

  openAddEntityMenu(devKey) {
    this.currentTab = "devices";
    this.currentDevice = devKey;
    this.currentView = "add-entity";
    this.renderContent();
  },

  renderAddEntityMenuPage() {
    const devKey = this.currentDevice;
    if (!devKey || !this.manifest || !this.manifest[devKey]) {
      return `<div class="hint">Устройство не найдено.</div>`;
    }
    const dev = this.manifest[devKey];

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.openDevice('${esc(devKey)}')">← Назад</button>
          <span class="page-title">Добавить сущность в «${esc(dev.device_name || devKey)}»</span>
        </div>
        <div class="meta-block">
          <div class="meta-title">Что добавить?</div>
          <div class="row">
            <button class="primary" onclick="this.getRootNode().host.openNewTemplateForDevice('${esc(devKey)}')">Новая сущность</button>
            <button onclick="this.getRootNode().host.openChooseTemplateForDevice('${esc(devKey)}')">Из существующего шаблона</button>
          </div>
        </div>
      </div>
    `;
  },

  openNewDevice() {
    this._draft = {
      key: "", device_name: "", manufacturer: "Ujin", model: "", photo: "",
      _keyTouched: false,
      error: ""
    };
    this.currentView = "new-device";
    this.renderContent();
  },

  openNewModule() {
    this._draft = { m: "", model: "", error: "" };
    this.currentView = "new-module";
    this.renderContent();
  },

  cancelView() {
    if (this.currentTab === "help") this.currentTab = "devices";
    this.currentView = null;
    this._draft = null;
    this._choose = null;
    this.renderContent();
  },

  _draftSet(field, value) {
    if (!this._draft) return;
    this._draft[field] = value;
    if (field === "signal") {
      this._applySignalHint(this._draft, value);
    }
    this.markDirty();
  },

  _draftSetCheck(field, checked) { if (this._draft) { this._draft[field] = !!checked; this.markDirty(); } },

  _draftKeySet(value) {
    if (!this._draft) return;
    this._draft.key = value;
    this._draft._keyTouched = true;
    this.markDirty();
  },

  _draftNameSet(value) {
    if (!this._draft) return;
    this._draft.name = value;
    if (!this._draft._keyTouched) {
      this._draft.key = sanitizeKey(value, true);
    }
    this.markDirty();
  },

  _draftDeviceNameSet(value) {
    if (!this._draft) return;
    this._draft.device_name = value;
    if (!this._draft._keyTouched) {
      this._draft.key = sanitizeKey(this._draft.model || value, false);
    }
    this.markDirty();
  },

  _draftModelSet(value) {
    if (!this._draft) return;
    this._draft.model = value;
    if (!this._draft._keyTouched) {
      this._draft.key = sanitizeKey(value || this._draft.device_name, false);
    }
    this.markDirty();
  },

  _draftSignalSet(value) {
    if (!this._draft) return;
    this._draft.signal = value;
    this._applySignalHint(this._draft, value);
    this.markDirty();
  },

  _applySignalHintFromButton() {
    if (!this._draft) return;
    this._applySignalHint(this._draft, this._draft.signal, true);
    this.markDirty();
    this.renderContent();
  },

  _applySignalHint(d, signal, force = false) {
    if (!d || !signal) return;
    const hint = SIGNAL_HINTS[signal];
    if (!hint) return;

    if (!d.type || force) d.type = hint.type || d.type;
    if (!d.device_class || force) d.device_class = hint.device_class || "";
    if (!d.unit || force) d.unit = hint.unit || "";
    if (!d.state_class || force) d.state_class = hint.state_class || "";
    if (!d.category || force) d.category = hint.category || "";
    if (!d.name || force) d.name = hint.name || "";
    if (!d.description || force) d.description = hint.description || "";
  },

  _draftAddSignalHint() {
    const d = this._draft;
    if (!d) return;
    const signal = String(d.signal || "").trim();
    if (!signal) { d.error = "Сначала укажите signal."; this.renderContent(); return; }

    const existing = SIGNAL_HINTS[signal] || {};
    const desc = prompt("Описание для базы ключей (signal: " + signal + ")", d.description || existing.description || "");
    if (desc === null) return;

    const entry = {
      type: d.type || existing.type || "sensor",
      device_class: d.device_class || existing.device_class || "",
      unit: d.unit || existing.unit || "",
      state_class: d.state_class || existing.state_class || "",
      category: d.category || existing.category || "main",
      name: d.name || existing.name || signal,
      description: desc || existing.description || "",
    };
    SIGNAL_HINTS[signal] = entry;
    d.description = entry.description;
    this.markDirty();
    this._saveSignalHints();
    this.renderContent();
  },

  _draftDeleteSignalHint() {
    const d = this._draft;
    if (!d) return;
    const signal = String(d.signal || "").trim();
    if (!signal) return;
    if (!SIGNAL_HINTS[signal]) return;
    if (!confirm(`Удалить ключ "${signal}" из базы?`)) return;
    delete SIGNAL_HINTS[signal];
    this.markDirty();
    this._saveSignalHints();
    this.renderContent();
  },

  async _saveSignalHints() {
    try {
      if (this._hass && this._hass.callApi) {
        await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
      }
    } catch (e) {
      console.warn("Не удалось сохранить базу сигналов:", e);
    }
  },

  _draftTypeChange(value) {
    if (!this._draft) return;
    this._draft.type = value;
    if (value === "sensor" && this._draft.category === "config") {
      this._draft.category = "main";
    }
    this.markDirty();
    this.renderContent();
  },

  _draftJson(field, text) {
    if (!this._draft) return;
    try { this._draft[field] = JSON.parse(text); this.markDirty(); }
    catch (e) { alert("Ошибка в JSON: " + e.message); }
  },

  _draftToggleField(field) {
    const d = this._draft;
    if (!d) return;
    const type = d.type || "sensor";
    if (!Array.isArray(d.fields)) {
      d.fields = mergedFields(TYPE_FIELDS[type] || TYPE_FIELDS.sensor, d);
    }
    const idx = d.fields.indexOf(field);
    if (idx >= 0) d.fields.splice(idx, 1);
    else d.fields.push(field);
    if (d.fields.length === 0) d.fields = null;
    this.markDirty();
    this.renderContent();
  },

  _draftResetFields() {
    if (!this._draft) return;
    this._draft.fields = null;
    this.markDirty();
    this.renderContent();
  },

  // ---------- draft: value_map / options ----------

  _draftValueMapInit() {
    if (!this._draft) return {};
    if (!this._draft.value_map || typeof this._draft.value_map !== "object" || Array.isArray(this._draft.value_map)) {
      this._draft.value_map = {};
    }
    return this._draft.value_map;
  },

  _draftValueMapField(oldKey, newKey, newVal) {
    const map = this._draftValueMapInit();
    const finalKey = (newKey !== undefined && newKey !== null) ? String(newKey) : String(oldKey);
    const finalVal = newVal !== undefined ? String(newVal) : "";
    const oldVal = map[String(oldKey)];
    if (String(oldKey) === finalKey && oldVal === finalVal) return;
    if (oldKey !== undefined && oldKey !== null && String(oldKey) !== finalKey) {
      delete map[oldKey];
    }
    map[finalKey] = finalVal;
    this.markDirty();
  },

  _draftValueMapAdd() {
    const map = this._draftValueMapInit();
    let n = 1;
    while (map[String(n)] !== undefined) n++;
    map[String(n)] = "";
    this.markDirty();
    this.renderContent();
  },

  _draftValueMapDelete(key) {
    const map = this._draftValueMapInit();
    delete map[key];
    this.markDirty();
    this.renderContent();
  },

  _draftOptionsInit() {
    if (!this._draft) return [];
    if (!Array.isArray(this._draft.options)) this._draft.options = [];
    return this._draft.options;
  },

  _draftOptionField(idx, field, value) {
    const list = this._draftOptionsInit();
    if (!list[idx]) list[idx] = { value: 0, label: "" };
    const item = list[idx];
    if (field === "value") {
      const trimmed = String(value).trim();
      const num = Number(trimmed);
      item.value = (trimmed !== "" && !isNaN(num)) ? num : value;
    } else {
      item[field] = value;
    }
    this.markDirty();
  },

  _draftOptionAdd() {
    const list = this._draftOptionsInit();
    list.push({ value: 0, label: "" });
    this.markDirty();
    this.renderContent();
  },

  _draftOptionDelete(idx) {
    const list = this._draftOptionsInit();
    list.splice(idx, 1);
    this.markDirty();
    this.renderContent();
  },

  // ---------- draft: climate features (как в climate_features.js) ----------

  _draftFeaturesInit() {
    if (!this._draft) return {};
    if (!this._draft.features || typeof this._draft.features !== "object" || Array.isArray(this._draft.features)) {
      this._draft.features = {};
    }
    return this._draft.features;
  },

  _draftFeatureField(field, value) {
    const f = this._draftFeaturesInit();
    f[field] = value;
    this.markDirty();
  },

  _draftFeatureNumber(field, value) {
    const f = this._draftFeaturesInit();
    const trimmed = String(value).trim();
    if (trimmed === "") delete f[field];
    else {
      const n = Number(trimmed);
      f[field] = isNaN(n) ? trimmed : n;
    }
    this.markDirty();
  },

  _draftFeatureListItem(listKey, itemIdx, value) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f[listKey])) f[listKey] = [];
    f[listKey][itemIdx] = value;
    this.markDirty();
  },

  _draftFeatureListAdd(listKey) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f[listKey])) f[listKey] = [];
    f[listKey].push("");
    this.markDirty();
    this.renderContent();
  },

  _draftFeatureListDelete(listKey, itemIdx) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f[listKey])) return;
    f[listKey].splice(itemIdx, 1);
    this.markDirty();
    this.renderContent();
  },

  _draftFeatureModeValue(modeIdx, rawValue) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.mode)) return;
    const m = f.mode[modeIdx];
    if (!m) return;
    const trimmed = String(rawValue).trim();
    if (trimmed.includes(",")) {
      m.value = trimmed.split(",").map(s => {
        const n = Number(s.trim());
        return (s.trim() !== "" && !isNaN(n)) ? n : s.trim();
      });
    } else {
      const n = Number(trimmed);
      m.value = (trimmed !== "" && !isNaN(n)) ? n : rawValue;
    }
    this.markDirty();
  },

  _draftFeatureModeField(modeIdx, field, value) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.mode)) return;
    const m = f.mode[modeIdx];
    if (!m) return;
    m[field] = value;
    this.markDirty();
  },

  _draftFeatureModeAdd() {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.mode)) f.mode = [];
    f.mode.push({ value: 0, hvac: "off", name: "" });
    this.markDirty();
    this.renderContent();
  },

  _draftFeatureModeDelete(modeIdx) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.mode)) return;
    f.mode.splice(modeIdx, 1);
    this.markDirty();
    this.renderContent();
  },

  _draftFeaturePresetField(presetIdx, field, value) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.preset)) return;
    const p = f.preset[presetIdx];
    if (!p) return;
    if (field === "value") {
      const trimmed = String(value).trim();
      const n = Number(trimmed);
      p.value = (trimmed !== "" && !isNaN(n)) ? n : value;
    } else {
      p[field] = value;
    }
    this.markDirty();
  },

  _draftFeaturePresetNumber(presetIdx, field, value) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.preset)) return;
    const p = f.preset[presetIdx];
    if (!p) return;
    const trimmed = String(value).trim();
    if (trimmed === "") delete p[field];
    else {
      const n = Number(trimmed);
      p[field] = isNaN(n) ? trimmed : n;
    }
    this.markDirty();
  },

  _draftFeaturePresetAdd() {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.preset)) f.preset = [];
    f.preset.push({ value: 0, name: "" });
    this.markDirty();
    this.renderContent();
  },

  _draftFeaturePresetDelete(presetIdx) {
    const f = this._draftFeaturesInit();
    if (!Array.isArray(f.preset)) return;
    f.preset.splice(presetIdx, 1);
    this.markDirty();
    this.renderContent();
  },

  _draftRenderClimateFeatures(d) {
    const f = (d.features && typeof d.features === "object" && !Array.isArray(d.features)) ? d.features : {};
    const currentList = Array.isArray(f.current) ? f.current : [];
    const currentNames = Array.isArray(f.current_names) ? f.current_names : [];
    const modeList = Array.isArray(f.mode) ? f.mode : [];
    const presetList = Array.isArray(f.preset) ? f.preset : [];

    const numField = (label, field) => `
      <div class="field">
        <label>${esc(label)}</label>
        <input type="text" value="${esc(f[field] ?? "")}"
          onchange="this.getRootNode().host._draftFeatureNumber('${field}', this.value)">
      </div>
    `;
    const strField = (label, field) => `
      <div class="field">
        <label>${esc(label)}</label>
        <input type="text" value="${esc(f[field] ?? "")}"
          onchange="this.getRootNode().host._draftFeatureField('${field}', this.value)">
      </div>
    `;

    let html = `
      <div class="field">
        <label>target</label>
        <input type="text" value="${esc(f.target || "")}"
          onchange="this.getRootNode().host._draftFeatureField('target', this.value)">
      </div>
      <div class="field">
        <label>mode_signal</label>
        <input type="text" value="${esc(f.mode_signal || "")}"
          onchange="this.getRootNode().host._draftFeatureField('mode_signal', this.value)">
      </div>
      <div class="field">
        <label>preset_signal</label>
        <input type="text" value="${esc(f.preset_signal || "")}"
          onchange="this.getRootNode().host._draftFeatureField('preset_signal', this.value)">
      </div>

      ${numField("min_temp", "min_temp")}
      ${numField("max_temp", "max_temp")}
      ${numField("temperature_step", "temperature_step")}
      ${strField("min_temp_signal", "min_temp_signal")}
      ${strField("max_temp_signal", "max_temp_signal")}
      ${strField("temperature_step_signal", "temperature_step_signal")}

      <div class="field">
        <label>action_signal</label>
        <input type="text" value="${esc(f.action_signal || "")}"
          onchange="this.getRootNode().host._draftFeatureField('action_signal', this.value)">
      </div>
      ${strField("action_on", "action_on")}
      ${strField("action_off", "action_off")}

      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>current</label>
        <div style="width:100%;">
          ${currentList.map((v, i) => `
            <div class="kv-row">
              <input class="kv-val" type="text" value="${esc(v)}"
                onchange="this.getRootNode().host._draftFeatureListItem('current', ${i}, this.value)">
              <button class="small danger" onclick="this.getRootNode().host._draftFeatureListDelete('current', ${i})">✕</button>
            </div>
          `).join("") || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftFeatureListAdd('current')">+ current</button>
        </div>
      </div>

      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>current_names</label>
        <div style="width:100%;">
          ${currentNames.map((v, i) => `
            <div class="kv-row">
              <input class="kv-val" type="text" value="${esc(v)}"
                onchange="this.getRootNode().host._draftFeatureListItem('current_names', ${i}, this.value)">
              <button class="small danger" onclick="this.getRootNode().host._draftFeatureListDelete('current_names', ${i})">✕</button>
            </div>
          `).join("") || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftFeatureListAdd('current_names')">+ current_names</button>
        </div>
      </div>

      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>mode</label>
        <div style="width:100%;">
          ${modeList.map((m, i) => `
            <div class="kv-row">
              <input class="kv-key" type="text" value="${esc(Array.isArray(m.value) ? m.value.join(",") : (m.value ?? ""))}" placeholder="value"
                onchange="this.getRootNode().host._draftFeatureModeValue(${i}, this.value)">
              <input class="kv-val" type="text" value="${esc(m.hvac || "")}" placeholder="hvac"
                onchange="this.getRootNode().host._draftFeatureModeField(${i}, 'hvac', this.value)">
              <input class="kv-val" type="text" value="${esc(m.name || "")}" placeholder="name"
                onchange="this.getRootNode().host._draftFeatureModeField(${i}, 'name', this.value)">
              <button class="small danger" onclick="this.getRootNode().host._draftFeatureModeDelete(${i})">✕</button>
            </div>
          `).join("") || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftFeatureModeAdd()">+ режим</button>
        </div>
      </div>

      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>preset</label>
        <div style="width:100%;">
          ${presetList.map((p, i) => `
            <div class="kv-row" style="flex-wrap:wrap;">
              <input class="kv-key" type="text" value="${esc(p.value ?? "")}" placeholder="value"
                onchange="this.getRootNode().host._draftFeaturePresetField(${i}, 'value', this.value)">
              <input class="kv-val" type="text" value="${esc(p.name || "")}" placeholder="name"
                onchange="this.getRootNode().host._draftFeaturePresetField(${i}, 'name', this.value)">
              <input class="kv-val" type="text" value="${esc(p.min_temp ?? "")}" placeholder="min_temp"
                onchange="this.getRootNode().host._draftFeaturePresetNumber(${i}, 'min_temp', this.value)">
              <input class="kv-val" type="text" value="${esc(p.max_temp ?? "")}" placeholder="max_temp"
                onchange="this.getRootNode().host._draftFeaturePresetNumber(${i}, 'max_temp', this.value)">
              <input class="kv-val" type="text" value="${esc(p.temperature_step ?? "")}" placeholder="temperature_step"
                onchange="this.getRootNode().host._draftFeaturePresetNumber(${i}, 'temperature_step', this.value)">
              <button class="small danger" onclick="this.getRootNode().host._draftFeaturePresetDelete(${i})">✕</button>
            </div>
          `).join("") || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftFeaturePresetAdd()">+ пресет</button>
        </div>
      </div>
    `;

    return html;
  },

  // ---------- draft: utc как select + ручной ввод ----------

  _draftRenderUtc(d) {
    const knownList = collectKnownSignals(this.manifest);
    const cur = d.utc === undefined || d.utc === null ? "" : String(d.utc);
    const select = renderRefKey(
      this,
      "utc",
      cur,
      knownList,
      `this.getRootNode().host._draftSet('utc', this.value)`
    );
    return `
      <div class="field"><label title="utc">Смещение UTC</label>
        ${select}
        <input type="text" value="${esc(cur)}" placeholder="ключ или минуты (time-utc или 180)"
          onchange="this.getRootNode().host._draftSet('utc', (() => { const v = this.value.trim(); if (v === '') return ''; if (/^[a-zA-Z_]/.test(v)) return v; const n = Number(v); return isNaN(n) ? v : n; })())"
          style="max-width:130px;">
      </div>
    `;
  },

  _renderTargetSelectors(d) {
    const target = d._target;
    if (!target || !target.devKey) return "";
    const dev = this.manifest[target.devKey];
    if (!dev) return "";

    const versions = ["base", ...Object.keys(dev.versions || {})];
    const secSel = renderSelect(
      SECTIONS,
      d._section || "sensors",
      `this.getRootNode().host._draftSet('_section', this.value)`
    );
    const verSel = renderSelect(
      versions,
      d._version || "base",
      `this.getRootNode().host._draftSet('_version', this.value)`
    );

    return `
      <div class="meta-block">
        <div class="meta-title">Куда добавить в устройстве ${esc(target.devKey)}</div>
        <div class="field"><label>секция</label>${secSel}</div>
        <div class="field"><label>версия</label>${verSel}</div>
      </div>
    `;
  },

  _draftRenderValueMap(d) {
    const map = (d.value_map && typeof d.value_map === "object" && !Array.isArray(d.value_map)) ? d.value_map : {};
    const keys = Object.keys(map);
    let rows = "";
    for (const k of keys) {
      rows += `
        <div class="kv-row">
          <input class="kv-key" type="text" value="${esc(k)}"
            onchange="this.getRootNode().host._draftValueMapField('${esc(k)}', this.value, this.nextElementSibling.value)">
          <input class="kv-val" type="text" value="${esc(map[k])}"
            onchange="this.getRootNode().host._draftValueMapField('${esc(k)}', this.previousElementSibling.value, this.value)">
          <button class="small danger" onclick="this.getRootNode().host._draftValueMapDelete('${esc(k)}')">✕</button>
        </div>
      `;
    }
    return `
      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label title="value_map">Соответствие значений</label>
        <div style="width:100%;">
          ${rows || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftValueMapAdd()">+ значение</button>
        </div>
      </div>
    `;
  },

  _draftRenderOptions(d) {
    const list = Array.isArray(d.options) ? d.options : [];
    let rows = "";
    list.forEach((o, oi) => {
      const val = o && o.value !== undefined ? o.value : "";
      const label = o && o.label !== undefined ? o.label : "";
      rows += `
        <div class="kv-row">
          <input class="kv-key" type="text" value="${esc(val)}" placeholder="значение"
            onchange="this.getRootNode().host._draftOptionField(${oi}, 'value', this.value)">
          <input class="kv-val" type="text" value="${esc(label)}" placeholder="подпись"
            onchange="this.getRootNode().host._draftOptionField(${oi}, 'label', this.value)">
          <button class="small danger" onclick="this.getRootNode().host._draftOptionDelete(${oi})">✕</button>
        </div>
      `;
    });
    return `
      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label title="options">Варианты выбора</label>
        <div style="width:100%;">
          ${rows || '<div class="hint">пусто</div>'}
          <button class="small" onclick="this.getRootNode().host._draftOptionAdd()">+ вариант</button>
        </div>
      </div>
    `;
  },

  _renderTypeSpecificFields(d) {
    const upd = `this.getRootNode().host._draftSet`;
    const knownList = collectKnownSignals(this.manifest);
    const type = d.type || "sensor";
    const effective = Array.isArray(d.fields) && d.fields.length
      ? d.fields
      : mergedFields(TYPE_FIELDS[type] || TYPE_FIELDS.sensor, d);
    const has = (f) => effective.includes(f);

    const refSelect = (field) => {
      const cur = d[field] === undefined || d[field] === null ? "" : String(d[field]);
      const select = renderRefKey(this, field, cur, knownList, `${upd}('${field}', this.value)`);
      return `
        <div class="field"><label>${field}</label>
          ${select}
          <input type="text" value="${esc(cur)}" placeholder="или вручную"
            oninput="${upd}('${field}', this.value)" style="max-width:130px;">
        </div>
      `;
    };

    const dcOptions = deviceClassesForType(type);
    const dcCur = String(d.device_class || "").toLowerCase();
    const dcList = dcOptions.includes(dcCur) || !dcCur ? dcOptions : [...dcOptions, dcCur];

    let html = "";

    if (has("device_class")) html += `<div class="field"><label>device_class</label>${renderSelect(dcList, dcCur, `${upd}('device_class', this.value)`)}</div>`;
    if (has("unit")) html += `<div class="field"><label>unit</label>${renderSelect(UNITS, d.unit, `${upd}('unit', this.value)`)}</div>`;
    if (has("state_class")) html += `<div class="field"><label>state_class</label>${renderSelect(STATE_CLASSES, d.state_class, `${upd}('state_class', this.value)`)}</div>`;

    if (has("min")) html += `<div class="field"><label>min</label><input type="number" value="${esc(d.min ?? "")}" oninput="${upd}('min', this.value === '' ? '' : Number(this.value))"></div>`;
    if (has("max")) html += `<div class="field"><label>max</label><input type="number" value="${esc(d.max ?? "")}" oninput="${upd}('max', this.value === '' ? '' : Number(this.value))"></div>`;
    if (has("step")) html += `<div class="field"><label>step</label><input type="number" value="${esc(d.step ?? "")}" oninput="${upd}('step', this.value === '' ? '' : Number(this.value))"></div>`;

    if (has("value_map")) html += this._draftRenderValueMap(d);
    if (has("options")) html += this._draftRenderOptions(d);
    if (has("features")) html += this._draftRenderClimateFeatures(d);

    if (has("enabled_by")) html += refSelect("enabled_by");
    if (has("inverted_by")) html += refSelect("inverted_by");
    if (has("brightness_max_key")) html += refSelect("brightness_max_key");
    if (has("alarm_key")) html += refSelect("alarm_key");
    if (has("position_signal")) html += refSelect("position_signal");
    if (has("position_max")) html += `<div class="field"><label>position_max</label><input type="number" value="${esc(d.position_max ?? "")}" oninput="${upd}('position_max', this.value === '' ? '' : Number(this.value))"></div>`;
    if (has("tilt_signal")) html += refSelect("tilt_signal");
    if (has("tilt_max")) html += `<div class="field"><label>tilt_max</label><input type="number" value="${esc(d.tilt_max ?? "")}" oninput="${upd}('tilt_max', this.value === '' ? '' : Number(this.value))"></div>`;

    return html;
  },

  _renderDraftFieldsSelector(d) {
    const effective = Array.isArray(d.fields) && d.fields.length
      ? d.fields
      : mergedFields(TYPE_FIELDS[d.type || "sensor"] || TYPE_FIELDS.sensor, d);
    const active = new Set(effective);
    const chips = ALL_FIELDS.map((f) => {
      const on = active.has(f);
      return `
        <button class="small ${on ? "primary" : ""}" style="margin:2px;"
          onclick="this.getRootNode().host._draftToggleField('${esc(f)}')">
          ${on ? "✓ " : ""}${esc(f)}
        </button>
      `;
    }).join("");

    return `
      <div class="tpl-group">
        <div class="tpl-group-title">Поля шаблона (какие показывать)</div>
        <div style="display:flex; flex-wrap:wrap; gap:2px;">${chips}</div>
        <div class="hint" style="margin-top:4px;">
          По умолчанию — поля по типу <code>${esc(d.type || "sensor")}</code>.
          <button class="small" onclick="this.getRootNode().host._draftResetFields()">сбросить к типу</button>
        </div>
      </div>
    `;
  },

  renderNewTemplatePage() {
    const d = this._draft || {};
    const upd = `this.getRootNode().host._draftSet`;
    const updCb = `this.getRootNode().host._draftSetCheck`;
    const hint = d.signal ? SIGNAL_HINTS[d.signal] : null;
    const inBase = !!hint;
    const effective = Array.isArray(d.fields) && d.fields.length
      ? d.fields
      : mergedFields(TYPE_FIELDS[d.type || "sensor"] || TYPE_FIELDS.sensor, d);
    const has = (f) => effective.includes(f);

    const cats = (d.type || "") === "sensor"
      ? CATEGORIES.filter(c => c !== "config")
      : CATEGORIES;

    const domain = d.type || "sensor";
    const nameKey = d.name_key || "";
    const translationRu = nameKey ? getTranslation(this, domain, nameKey, "ru") : "";
    const translationEn = nameKey ? getTranslation(this, domain, nameKey, "en") : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Новый шаблон</span>
        </div>
        ${d.error ? `<div class="form-error">${esc(d.error)}</div>` : ""}
        ${this._renderTargetSelectors(d)}
        ${this._renderDraftFieldsSelector(d)}
        <div class="tpl-group">
          <div class="tpl-group-title">Основное</div>
          <div class="field"><label title="name">Название сущности</label>
            <input type="text" value="${esc(d.name)}" placeholder="например, Температура воздуха"
              oninput="this.getRootNode().host._draftNameSet(this.value)">
          </div>
          <div class="field"><label title="ключ шаблона">Ключ (технический) *</label>
            <input type="text" value="${esc(d.key)}" placeholder="TEMPERATURE"
              oninput="this.getRootNode().host._draftKeySet(this.value)">
          </div>
          <div class="field"><label title="type">Тип</label>
            ${renderSelect(TYPES, d.type, `this.getRootNode().host._draftTypeChange(this.value)`)}
          </div>
          <div class="field"><label title="role">Роль: ключ</label>
            <input type="checkbox" ${d.role === "key" ? "checked" : ""} onchange="${updCb}('role', this.checked ? 'key' : 'entity')">
          </div>
          <div class="field"><label title="signal">Сигнал</label>
            <input type="text" value="${esc(d.signal)}" placeholder="например, term" oninput="this.getRootNode().host._draftSignalSet(this.value)">
            ${inBase ? `<button class="small" title="Подставить поля из базы" onclick="this.getRootNode().host._applySignalHintFromButton()">из базы</button>` : ""}
            <button class="small" title="Добавить/обновить в базе сигналов"
              onclick="this.getRootNode().host._draftAddSignalHint()">${inBase ? "обновить в базе" : "добавить в базу известных ключей"}</button>
            ${inBase ? `<button class="small danger" title="Удалить из базы"
              onclick="this.getRootNode().host._draftDeleteSignalHint()">удалить из базы</button>` : ""}
          </div>
          ${hint && hint.description ? `<div class="hint" style="margin-left:108px;">${esc(hint.description)}</div>` : ""}
          <div class="field"><label title="description">Описание</label>
            <input type="text" value="${esc(d.description)}" placeholder="краткое описание сигнала"
              oninput="${upd}('description', this.value)">
          </div>
          <div class="field"><label title="name_key">Ключ перевода</label>
            <input type="text" value="${esc(nameKey)}" oninput="${upd}('name_key', this.value)">
          </div>
          <div class="field">
            <label title="перевод по name_key (ru)">Перевод (ru)</label>
            ${
              nameKey
                ? `<input type="text" value="${esc(translationRu)}" placeholder="Введите перевод для ${esc(domain)}.${esc(nameKey)}"
                    onchange="this.getRootNode().host.updateTranslation('${esc(domain)}', '${esc(nameKey)}', this.value, 'ru')">
                   ${translationRu ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${esc(translationRu)}</span>` : `<span class="hint" style="margin-left:8px;color:#b7791f;">нет перевода</span>`}`
                : `<span class="hint" style="color:#b7791f;">сначала задайте ключ перевода</span>`
            }
          </div>
          <div class="field">
            <label title="перевод по name_key (en)">English translation</label>
            ${
              nameKey
                ? `<input type="text" value="${esc(translationEn)}" placeholder="Enter English name for ${esc(domain)}.${esc(nameKey)}"
                    onchange="this.getRootNode().host.updateTranslation('${esc(domain)}', '${esc(nameKey)}', this.value, 'en')">
                   ${translationEn ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${esc(translationEn)}</span>` : `<span class="hint" style="margin-left:8px;color:#b7791f;">no translation</span>`}`
                : `<span class="hint" style="color:#b7791f;">set name_key first</span>`
            }
          </div>
          <div class="field"><label title="category">Категория</label>
            ${renderSelect(cats, d.category, `${upd}('category', this.value)`)}
          </div>
          <div class="field"><label title="icon">Иконка</label>
            <div style="flex:1; min-width:0;">
              <ha-icon-picker
                data-icon-kind="draft"
                data-icon-key="icon"
                value="${esc(d.icon)}"></ha-icon-picker>
            </div>
          </div>
          <div class="field"><label title="icon">Иконка (вручную)</label>
            <input type="text" value="${esc(d.icon)}" placeholder="mdi:..."
              oninput="${upd}('icon', this.value)">
          </div>
        </div>
        <div class="tpl-group">
          <div class="tpl-group-title">Данные (${esc(d.type || "sensor")})</div>
          ${this._renderTypeSpecificFields(d)}
        </div>
        <div class="tpl-group">
          <div class="tpl-group-title">Дополнительно</div>
          ${has("text") ? `<div class="field"><label title="text">Текст</label><input type="checkbox" ${d.text ? "checked" : ""} onchange="${updCb}('text', this.checked)"></div>` : ""}
          ${has("timestamp") ? `<div class="field"><label title="timestamp">Время (timestamp)</label><input type="checkbox" ${d.timestamp ? "checked" : ""} onchange="${updCb}('timestamp', this.checked)"></div>` : ""}
          ${has("utc") ? this._draftRenderUtc(d) : ""}
          ${has("reset_after") ? `
            <div class="field"><label title="reset_after">Импульс, мс</label>
              <input type="number" step="1" min="0" value="${esc(d.reset_after)}"
                oninput="${upd}('reset_after', this.value === '' ? '' : Math.round(Number(this.value)))">
            </div>
          ` : ""}
          ${has("cloud") ? `<div class="field"><label title="cloud">Облако</label><input type="checkbox" ${d.cloud ? "checked" : ""} onchange="${updCb}('cloud', this.checked)"></div>` : ""}
          <div class="field"><label title="disabled">Не создавать сущность</label>
            <input type="checkbox" ${d.disabled ? "checked" : ""} onchange="${updCb}('disabled', this.checked)">
          </div>
          <div class="field"><label title="reason">Причина</label>
            <input type="text" value="${esc(d.reason)}" oninput="${upd}('reason', this.value)">
          </div>
        </div>
        <div class="form-actions">
          <button class="primary" onclick="this.getRootNode().host.saveNewTemplate()">Создать шаблон</button>
          <button onclick="this.getRootNode().host.cancelView()">Отмена</button>
        </div>
      </div>
    `;
  },

  saveNewTemplate() {
    const d = this._draft;
    if (!d) return;

    if (typeof this._collectIconPickers === "function") {
      this._collectIconPickers();
    }
    const manual = this.shadowRoot && this.shadowRoot.querySelector('input[placeholder="mdi:..."]');
    if (manual && typeof manual.value === "string" && manual.value.trim() !== (d.icon || "")) {
      d.icon = manual.value.trim();
      this.markDirty();
    }

    const rawKey = String(d.key || "").trim();
    if (!/^[A-Za-z0-9_]+$/.test(rawKey)) {
      d.error = "Ключ должен быть латиницей (A-Z, 0-9, _).";
      this.renderContent();
      return;
    }
    const clean = rawKey.toUpperCase();

    if (!clean) { d.error = "Укажите ключ (технический)."; this.renderContent(); return; }
    if (this.manifest._templates[clean]) { d.error = `Шаблон "${clean}" уже существует.`; this.renderContent(); return; }

    const tpl = { type: (d.type || "sensor").trim(), signal: (d.signal || "").trim() || clean.toLowerCase() };
    if (d.role === "key") tpl.role = "key";
    if (d.name && d.name.trim()) tpl.name = d.name.trim();
    if (d.name_key && d.name_key.trim()) tpl.name_key = d.name_key.trim();
    if (d.category && d.category.trim()) tpl.category = d.category.trim();
    if (d.icon && d.icon.trim()) tpl.icon = d.icon.trim();
    if (d.device_class && d.device_class.trim()) tpl.device_class = d.device_class.trim();
    if (d.unit && d.unit.trim()) tpl.unit = d.unit.trim();
    if (d.state_class && d.state_class.trim()) tpl.state_class = d.state_class.trim();
    if (d.enabled_by && d.enabled_by.trim()) tpl.enabled_by = d.enabled_by.trim();
    if (d.inverted_by && d.inverted_by.trim()) tpl.inverted_by = d.inverted_by.trim();
    if (d.brightness_max_key && d.brightness_max_key.trim()) tpl.brightness_max_key = d.brightness_max_key.trim();
    if (d.alarm_key && d.alarm_key.trim()) tpl.alarm_key = d.alarm_key.trim();
    if (d.position_signal && d.position_signal.trim()) tpl.position_signal = d.position_signal.trim();
    if (d.position_max !== "" && d.position_max !== null && d.position_max !== undefined) tpl.position_max = Number(d.position_max);
    if (d.tilt_signal && d.tilt_signal.trim()) tpl.tilt_signal = d.tilt_signal.trim();
    if (d.tilt_max !== "" && d.tilt_max !== null && d.tilt_max !== undefined) tpl.tilt_max = Number(d.tilt_max);
    if (d.utc !== "" && d.utc !== null && d.utc !== undefined) {
      const v = d.utc;
      if (typeof v === "string" && v.trim() !== "" && isNaN(Number(v))) tpl.utc = v.trim();
      else if (v !== "") tpl.utc = Number(v);
    }
    if (d.reset_after !== "" && d.reset_after !== null && d.reset_after !== undefined) {
      tpl.reset_after = Math.round(Number(d.reset_after));
    }
    if (d.text) tpl.text = true;
    if (d.timestamp) tpl.timestamp = true;
    if (d.cloud) tpl.cloud = true;
    if (d.disabled) tpl.disabled = true;
    if (d.reason && d.reason.trim()) tpl.reason = d.reason.trim();

    if (d.min !== undefined && d.min !== "") tpl.min = Number(d.min);
    if (d.max !== undefined && d.max !== "") tpl.max = Number(d.max);
    if (d.step !== undefined && d.step !== "") tpl.step = Number(d.step);

    if (d.value_map && typeof d.value_map === "object" && Object.keys(d.value_map).length) tpl.value_map = d.value_map;
    if (Array.isArray(d.options) && d.options.length) tpl.options = d.options;
    if (d.features && typeof d.features === "object" && Object.keys(d.features).length) tpl.features = d.features;

    if (Array.isArray(d.fields) && d.fields.length) tpl.fields = Array.from(new Set(d.fields));

    const catErr = this._templateCategoryError(tpl.type, tpl.category);
    if (catErr) { d.error = catErr; this.renderContent(); return; }

    this.manifest._templates[clean] = tpl;
    this.openTemplates.add(clean);

    const target = d._target;
    if (target && target.devKey) {
      const dev = this.manifest[target.devKey];
      if (dev) {
        const ver = d._version || "base";
        const container = ver === "base" ? dev.base : (dev.versions && dev.versions[ver]);
        const sec = d._section || "sensors";
        if (!container) {
          d.error = `Версия "${ver}" не найдена у устройства.`;
          this.renderContent();
          return;
        }
        if (!container[sec]) container[sec] = [];
        if (!container[sec].includes(clean)) container[sec].push(clean);
      }
    }

    this.markDirty();
    this.cancelView();
    if (target && target.devKey) {
      this.openDevice(target.devKey);
    } else {
      this.renderTemplates();
    }
  },

  _templateCategoryError(type, category) {
    return templateCategoryError(type, category);
  },

  renderNewDevicePage() {
    const d = this._draft || {};
    const upd = `this.getRootNode().host._draftSet`;
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Новое устройство</span>
        </div>
        ${d.error ? `<div class="form-error">${esc(d.error)}</div>` : ""}
        <div class="meta-block">
          <div class="meta-title">Модель и производитель</div>
          <div class="row"><label title="device_name">Название</label>
            <input type="text" value="${esc(d.device_name)}" placeholder="например, Датчик температуры"
              oninput="this.getRootNode().host._draftDeviceNameSet(this.value)">
          </div>
          <div class="row"><label title="model">Модель</label>
            <input type="text" value="${esc(d.model)}" placeholder="например, my_model"
              oninput="this.getRootNode().host._draftModelSet(this.value)">
          </div>
          <div class="row"><label title="ключ устройства">Ключ (технический) *</label>
            <input type="text" value="${esc(d.key)}" placeholder="my_model"
              oninput="this.getRootNode().host._draftKeySet(this.value)">
          </div>
          <div class="row"><label title="manufacturer">Производитель</label>
            <input type="text" value="${esc(d.manufacturer)}" oninput="${upd}('manufacturer', this.value)">
          </div>
          <div class="row"><label title="photo">Фото</label>
            <input type="text" value="${esc(d.photo)}" placeholder="/local/ujin/model.png" oninput="${upd}('photo', this.value)">
          </div>
        </div>
        <div class="form-actions">
          <button class="primary" onclick="this.getRootNode().host.saveNewDevice()">Создать устройство</button>
          <button onclick="this.getRootNode().host.cancelView()">Отмена</button>
        </div>
      </div>
    `;
  },

  saveNewDevice() {
    const d = this._draft;
    if (!d) return;
    const rawKey = String(d.key || "").trim();
    if (!/^[a-z0-9_]+$/.test(rawKey)) {
      d.error = "Ключ должен быть латиницей (a-z, 0-9, _).";
      this.renderContent();
      return;
    }
    const clean = rawKey;

    if (!clean) { d.error = "Укажите ключ (технический)."; this.renderContent(); return; }
    if (this.manifest[clean]) { d.error = `Устройство "${clean}" уже существует.`; this.renderContent(); return; }

    const isChildModel = /^ujin-module-m/i.test(String(d.model || clean));
    const dev = {
      device_name: (d.device_name || "").trim() || clean,
      manufacturer: (d.manufacturer || "").trim() || "Ujin",
      model: (d.model || "").trim() || clean,
      base: {
        switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
        lights: [], valves: [], climate: [], buttons: [], selects: [],
        covers: [], unclear: []
      },
      versions: {}
    };
    if (!isChildModel) dev.versions = {};
    else delete dev.versions;

    if (d.photo && d.photo.trim()) dev.photo = d.photo.trim();

    this.manifest[clean] = dev;
    this.markDirty();
    this.cancelView();
    this.renderAll();
  },

  renderNewModulePage() {
    const d = this._draft || {};
    const upd = `this.getRootNode().host._draftSet`;
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Новый модуль</span>
        </div>
        ${d.error ? `<div class="form-error">${esc(d.error)}</div>` : ""}
        <div class="meta-block">
          <div class="row"><label title="m">m (код) *</label>
            <input type="text" value="${esc(d.m)}" placeholder="1627" oninput="${upd}('m', this.value)">
          </div>
          <div class="row"><label title="model">Модель *</label>
            <input type="text" value="${esc(d.model)}" placeholder="zgb_gs361a_h04" oninput="${upd}('model', this.value)">
          </div>
        </div>
        <div class="form-actions">
          <button class="primary" onclick="this.getRootNode().host.saveNewModule()">Создать модуль</button>
          <button onclick="this.getRootNode().host.cancelView()">Отмена</button>
        </div>
      </div>
    `;
  },

  saveNewModule() {
    const d = this._draft;
    if (!d) return;
    const m = String(d.m || "").trim();
    if (!m) { d.error = "Укажите код m."; this.renderContent(); return; }
    if (!/^\d+$/.test(m)) { d.error = "Код m должен быть числом."; this.renderContent(); return; }
    if (this.manifest._modules[m]) { d.error = `Модуль m=${m} уже существует.`; this.renderContent(); return; }
    const model = String(d.model || "").trim();
    if (!model) { d.error = "Укажите модель."; this.renderContent(); return; }

    this.manifest._modules[m] = model;
    this.markDirty();
    this.cancelView();
    this.renderModules();
  },
};