// ui/views_import.js
import { esc, renderSelect, templateCategoryError } from "./helpers.js";
import { parseInboxFile, normalizeKey, uniqueTemplateKey } from "./import_parser.js";
import { SIGNAL_HINTS } from "./signal_hints.js";
import { TYPES, TYPE_TO_DOMAIN, isDeviceClassAllowed } from "./constants.js";

const SECTIONS = [
  "sensors", "binary_sensors", "switches", "numbers", "selects",
  "buttons", "lights", "valves", "climate", "texts", "covers", "meters",
];

const TYPES_LIST = [
  "sensor", "binary_sensor", "switch", "number", "select",
  "button", "light", "valve", "climate", "text", "cover",
];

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
  text: "texts",
  cover: "covers",
  meter: "meters",
};

const TPL_FORMAT_VERSION = 1;
const TPL_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
const TPL_KEY_RE = /^[^\s.][^\s]*$/;

export const importViews = {
  openImportInbox() {
    this.currentTab = "import";
    this.currentView = "import-inbox";
    this.currentDevice = null;
    this._importList = [];
    this._importParsed = null;
    this.renderContent();
  },

  async _loadInboxList() {
    try {
      const res = await this._hass.callApi("GET", "ujin/inbox");
      this._importList = (res && res.files) || [];
    } catch (e) {
      console.warn("Не удалось получить список файлов инбокса:", e);
      this._importList = [];
    }
  },

  async _bindImportInboxPage() {
    await this._loadInboxList();
    const listEl = this.shadowRoot.getElementById("inbox-list");
    if (listEl) listEl.innerHTML = this._renderInboxRows();
  },

  _renderInboxRows() {
    const files = this._importList || [];
    if (files.length === 0) {
      return `<div class="hint" style="padding:8px;">Файлов нет. Нажмите «Загрузить файл».</div>`;
    }
    return files.map(f => `
      <div class="pick-row" data-inbox-name="${esc(f.name)}">
        <span class="name">${esc(f.name)}</span>
        <span class="sig">${f.size} B</span>
        <span class="type">
          <button class="small primary" onclick="this.getRootNode().host._importPreview('${esc(f.name)}')">Импортировать</button>
          <button class="small danger" onclick="this.getRootNode().host._importDelete('${esc(f.name)}')">✕</button>
        </span>
      </div>
    `).join("");
  },

  renderImportInboxPage() {
    return `
      <div class="device-page">
        <div class="page-actions">
          <span class="page-title">Данные для обработки</span>
          <button class="small primary" onclick="this.getRootNode().host._importUpload()">Загрузить файл</button>
        </div>
        <div class="hint" style="margin-bottom:8px;">
          Файлы из <code>config/ujin_inbox/</code>. «Импортировать» — разобрать и показать предпросмотр.
          Сохранение и восстановление базы устройств — на вкладке «Резервные копии».
        </div>
        <div id="inbox-list" class="list-scroll">
          <div class="hint">Загрузка списка...</div>
        </div>
      </div>
    `;
  },

  async _importPreview(fileName) {
    try {
      const res = await this._hass.callApi("GET", `ujin/inbox?name=${encodeURIComponent(fileName)}`);
      const content = res && res.content;
      this._importParsed = parseInboxFile(fileName, content, this.manifest);
      this._importTargetDevice = this._guessImportTargetDevice(this._importParsed);
      this._importNewDevName = undefined;
      this._importNewModel = undefined;
      this.currentView = "import-preview";
      this.renderContent();
    } catch (e) {
      alert("Ошибка чтения файла: " + (e.message || e));
    }
  },

  _guessImportTargetDevice(p) {
    if (!p || !this.manifest) return "__new__";
    const devKey = p.modelKey;
    if (devKey && this.manifest[devKey]) return devKey;

    if (p.model) {
      const norm = normalizeKey(p.model);
      for (const key of Object.keys(this.manifest)) {
        if (key.startsWith("_")) continue;
        const dev = this.manifest[key];
        if (!dev || typeof dev !== "object") continue;
        if (normalizeKey(dev.model || "") === norm) return key;
      }
    }

    if (p.m && this.manifest._modules && this.manifest._modules[p.m]) {
      const modModel = this.manifest._modules[p.m];
      if (modModel && this.manifest[modModel]) return modModel;
    }

    return "__new__";
  },

  _importSetTargetDevice(value) {
    this._importTargetDevice = value;
    this.renderContent();
  },

  _importSetNewDevName(value) {
    this._importNewDevName = value;
  },

  _importSetNewModel(value) {
    this._importNewModel = value;
  },

  _newDeviceDraft(p) {
    const defModel = p.model
      || (p.m ? `ujin-module-m${p.m}` : (p.modelKey || normalizeKey(p.serial || "") || "ujin_device"));
    const defName = p.model
      || (p.m ? `Дочерний модуль m${p.m}` : (p.modelKey || p.serial || "Новое устройство"));
    return {
      name: this._importNewDevName !== undefined ? this._importNewDevName : defName,
      model: this._importNewModel !== undefined ? this._importNewModel : defModel,
    };
  },

  _importRegisterModule(p, finalDevKey) {
    if (!p.m || !this.manifest._modules) return;
    const prev = this.manifest._modules[p.m];
    if (prev && prev !== finalDevKey) {
      const ok = confirm(`Код m=${p.m} уже привязан к устройству "${prev}".\nПерепривязать к "${finalDevKey}"?`);
      if (!ok) return;
    }
    this.manifest._modules[p.m] = finalDevKey;
  },

  _findTemplateBySignal(signal) {
    if (!this.manifest || !this.manifest._templates) return null;
    for (const [k, t] of Object.entries(this.manifest._templates)) {
      if (t && t.signal === signal) return k;
    }
    return null;
  },

  _importDelete(fileName) {
    if (!confirm(`Удалить файл "${fileName}" из инбокса?`)) return;
    this._hass.callApi("DELETE", `ujin/inbox?name=${encodeURIComponent(fileName)}`)
      .then(() => this._bindImportInboxPage())
      .catch(e => alert("Ошибка удаления: " + (e.message || e)));
  },

  _importUpload() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const text = String(reader.result || "");
          let content;
          try { content = JSON.parse(text); } catch { content = text; }
          await this._hass.callApi("POST", "ujin/inbox", {
            name: file.name,
            content: content,
          });
          await this._bindImportInboxPage();
        } catch (e) {
          alert("Ошибка загрузки: " + (e.message || e));
        }
      };
      reader.readAsText(file);
    };
    input.click();
  },

  _importStatus(p) {
    const targetDev = this._importTargetDevice || "__new__";
    const deviceExists = targetDev !== "__new__" && !!(this.manifest && this.manifest[targetDev]);
    const newTemplates = (p.actions || []).filter(a => a.kind === "create_template" && !this.manifest?._templates?.[a.tplKey]);
    const known = (p.actions || []).filter(a => a.kind === "known");
    const unknown = (p.unknownKeys || []).filter(u => !u._moved);
    const moduleExists = p.m ? !!(this.manifest?._modules && this.manifest._modules[p.m]) : true;

    return {
      targetDev,
      deviceExists,
      newTemplates,
      known,
      unknown,
      moduleExists,
      needCreateDevice: targetDev === "__new__",
      needCreateTemplates: newTemplates.length > 0,
      needModule: !!(p.m && !moduleExists),
      hasChanges: targetDev === "__new__" || newTemplates.length > 0 || unknown.length > 0 || !moduleExists,
    };
  },

  _importSetActionVersion(idx, value) {
    if (!this._importParsed || !this._importParsed.actions) return;
    const a = this._importParsed.actions[idx];
    if (!a) return;
    a._version = value;
  },

  _importSetActionDescription(idx, value) {
    if (!this._importParsed || !this._importParsed.actions) return;
    const a = this._importParsed.actions[idx];
    if (!a) return;
    a._description = value;
  },

  _importSetKnownBase(idx, field, value) {
    const a = this._importParsed && this._importParsed.actions ? this._importParsed.actions[idx] : null;
    if (!a) return;
    a[`_base_${field}`] = value;
  },

  async _importAddKnownToBase(idx) {
    const a = this._importParsed && this._importParsed.actions ? this._importParsed.actions[idx] : null;
    if (!a || !a.signal || SIGNAL_HINTS[a.signal]) return;
    const entry = {
      type: a._base_type || "sensor",
      device_class: a._base_device_class || "",
      unit: a._base_unit || "",
      state_class: a._base_state_class || "",
      category: a._base_category || "main",
      name: a._base_name || a.signal,
      description: a._base_description || "",
    };
    SIGNAL_HINTS[a.signal] = entry;
    await this._importSaveSignalHints({ [a.signal]: entry });
    this._setStatus("✓", "ok");
    this.renderContent();
  },

  _importSetUnknownDraft(idx, field, value) {
    if (!this._importParsed || !this._importParsed.unknownKeys) return;
    const u = this._importParsed.unknownKeys[idx];
    if (!u) return;
    if (field === "section") u._pendingSection = value;
    else if (field === "version") u._pendingVersion = value;
    else if (field === "description") u._pendingDescription = value;
    else if (field === "type") u._pendingType = value;
    else if (field === "disabled") u._pendingDisabled = !!value;
  },

  _importSetUnknownBase(idx, field, value) {
    if (!this._importParsed || !this._importParsed.unknownKeys) return;
    const u = this._importParsed.unknownKeys[idx];
    if (!u) return;
    u[`_base_${field}`] = value;
  },

  async _importAddUnknownToBase(idx) {
    if (!this._importParsed || !this._importParsed.unknownKeys) return;
    const u = this._importParsed.unknownKeys[idx];
    if (!u || !u.signal || SIGNAL_HINTS[u.signal]) return;
    const entry = {
      type: u._base_type || u._pendingType || u._type || "sensor",
      device_class: u._base_device_class || "",
      unit: u._base_unit || "",
      state_class: u._base_state_class || "",
      category: u._base_category || "main",
      name: u._base_name || u.signal,
      description: u._base_description || u._pendingDescription || "",
    };
    SIGNAL_HINTS[u.signal] = entry;
    await this._importSaveSignalHints({ [u.signal]: entry });
    this._setStatus("✓", "ok");
    this.renderContent();
  },

  _ensureDeviceForKey(finalDevKey, modelName) {
    if (!this.manifest[finalDevKey]) {
      this.manifest[finalDevKey] = {
        device_name: modelName,
        manufacturer: "Ujin",
        model: modelName,
        base: {
          switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
          lights: [], valves: [], climate: [], buttons: [], selects: [], texts: [],
          covers: []
        },
        versions: {}
      };
    } else {
      const dev = this.manifest[finalDevKey];
      if (!dev.model) dev.model = modelName;
      if (!dev.device_name) dev.device_name = modelName;
      if (!dev.base) {
        dev.base = {
          switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
          lights: [], valves: [], climate: [], buttons: [], selects: [], texts: [],
          covers: []
        };
      }
      if (!dev.versions) dev.versions = {};
    }
    return this.manifest[finalDevKey];
  },

  _getContainer(dev, version, pVer) {
    const ver = version || pVer || "base";
    if (ver === "base") return dev.base;
    if (!dev.versions[ver]) {
      dev.versions[ver] = {
        switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
        lights: [], valves: [], climate: [], buttons: [], selects: [], texts: [],
        covers: []
      };
    }
    return dev.versions[ver];
  },

  async _importMoveUnknown(idx) {
    if (!this._importParsed || !this._importParsed.unknownKeys || !this.manifest) return;
    const u = this._importParsed.unknownKeys[idx];
    if (!u) return;

    const p = this._importParsed;
    const hint = SIGNAL_HINTS[u.signal] || {};
    const section = u._pendingSection || u._section || SECTION_BY_TYPE[hint.type] || "sensors";
    const version = u._pendingVersion || u._version || p.ver || "base";
    const description = (u._pendingDescription || u._description || hint.description || "").trim();
    const type = u._pendingType || u._type || hint.type || "sensor";
    const disabled = u._pendingDisabled !== undefined
      ? !!u._pendingDisabled
      : !!(u._disabled || hint.disabled || false);

    const targetDev = this._importTargetDevice || "__new__";
    const draft = this._newDeviceDraft(p);
    const deviceExists = targetDev !== "__new__" && !!this.manifest[targetDev];
    const finalDevKey = deviceExists ? targetDev : (p.modelKey || normalizeKey(draft.model) || "ujin_device");

    const dev = this._ensureDeviceForKey(finalDevKey, draft.name);
    if (!deviceExists) dev.model = draft.model;
    this._importRegisterModule(p, finalDevKey);

    const container = this._getContainer(dev, version, p.ver);
    if (!container[section]) container[section] = [];

    let tplKey = this._findTemplateBySignal(u.signal);
    if (!tplKey) {
      const baseKey = normalizeKey(u.signal).toUpperCase();
      tplKey = uniqueTemplateKey(this.manifest, baseKey, u.signal);
      if (tplKey && !this.manifest._templates[tplKey]) {
        const tpl = { type, signal: u.signal };
        if (hint.name) tpl.name = hint.name;
        if (hint.device_class) tpl.device_class = hint.device_class;
        if (hint.unit) tpl.unit = hint.unit;
        if (hint.state_class) tpl.state_class = hint.state_class;
        if (hint.category) tpl.category = hint.category;
        if (disabled) tpl.disabled = true;
        this.manifest._templates[tplKey] = tpl;
      }
    } else if (disabled && this.manifest._templates[tplKey]) {
      this.manifest._templates[tplKey].disabled = true;
    }

    const alreadyHas = (container[section] || []).some(ref =>
      (typeof ref === "string" && this.manifest._templates[ref] && this.manifest._templates[ref].signal === u.signal) ||
      (ref && ref.signal === u.signal));

    if (tplKey && !alreadyHas && !container[section].includes(tplKey)) {
      container[section].push(tplKey);
    }

    u._section = section;
    u._version = version;
    u._description = description;
    u._type = type;
    u._moved = true;
    u._movedSection = section;
    u._movedVersion = version;
    u._movedDevKey = finalDevKey;

    let hintsAdded = null;
    if (!SIGNAL_HINTS[u.signal]) {
      SIGNAL_HINTS[u.signal] = {
        type,
        device_class: hint.device_class || "",
        unit: hint.unit || "",
        state_class: hint.state_class || "",
        category: hint.category || "main",
        name: hint.name || u.signal,
        description: description || "Добавлено из инбокса.",
      };
      hintsAdded = { [u.signal]: SIGNAL_HINTS[u.signal] };
    }

    this.markDirty();
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      if (hintsAdded) await this._importSaveSignalHints(hintsAdded);
      this._setStatus("✓", "ok");
    } catch (e) {
      console.warn("Не удалось сохранить базу устройств после переноса:", e);
      this._setStatus("✕", "err");
    }

    this.renderContent();
  },

  async _importMoveAllUnknown() {
    if (!this._importParsed || !this._importParsed.unknownKeys || !this.manifest) return;
    const p = this._importParsed;
    const idxList = [];
    for (let i = 0; i < (p.unknownKeys || []).length; i++) {
      if (!p.unknownKeys[i]._moved) idxList.push(i);
    }
    if (idxList.length === 0) {
      alert("Нет необработанных неописанных сигналов.");
      return;
    }
    if (!confirm(`Перенести все неописанные сигналы (${idxList.length}) в устройство?`)) return;

    const targetDev = this._importTargetDevice || "__new__";
    const draft = this._newDeviceDraft(p);
    const deviceExists = targetDev !== "__new__" && !!this.manifest[targetDev];
    const finalDevKey = deviceExists ? targetDev : (p.modelKey || normalizeKey(draft.model) || "ujin_device");

    const dev = this._ensureDeviceForKey(finalDevKey, draft.name);
    if (!deviceExists) dev.model = draft.model;
    this._importRegisterModule(p, finalDevKey);

    let movedCount = 0;
    for (const idx of idxList) {
      const u = p.unknownKeys[idx];
      if (!u || u._moved) continue;
      const hint = SIGNAL_HINTS[u.signal] || {};
      const section = u._pendingSection || u._section || SECTION_BY_TYPE[hint.type] || "sensors";
      const version = u._pendingVersion || u._version || p.ver || "base";
      const description = (u._pendingDescription || u._description || hint.description || "").trim();
      const type = u._pendingType || u._type || hint.type || "sensor";
      const disabled = u._pendingDisabled !== undefined
        ? !!u._pendingDisabled
        : !!(u._disabled || hint.disabled || false);

      const container = this._getContainer(dev, version, p.ver);
      if (!container[section]) container[section] = [];

      let tplKey = this._findTemplateBySignal(u.signal);
      if (!tplKey) {
        const baseKey = normalizeKey(u.signal).toUpperCase();
        tplKey = uniqueTemplateKey(this.manifest, baseKey, u.signal);
        if (tplKey && !this.manifest._templates[tplKey]) {
          const tpl = { type, signal: u.signal };
          if (hint.name) tpl.name = hint.name;
          if (hint.device_class) tpl.device_class = hint.device_class;
          if (hint.unit) tpl.unit = hint.unit;
          if (hint.state_class) tpl.state_class = hint.state_class;
          if (hint.category) tpl.category = hint.category;
          if (disabled) tpl.disabled = true;
          this.manifest._templates[tplKey] = tpl;
        }
      } else if (disabled && this.manifest._templates[tplKey]) {
        this.manifest._templates[tplKey].disabled = true;
      }

      const alreadyHas = (container[section] || []).some(ref =>
        (typeof ref === "string" && this.manifest._templates[ref] && this.manifest._templates[ref].signal === u.signal) ||
        (ref && ref.signal === u.signal));
      if (tplKey && !alreadyHas && !container[section].includes(tplKey)) {
        container[section].push(tplKey);
      }

      u._section = section;
      u._version = version;
      u._description = description;
      u._type = type;
      u._moved = true;
      u._movedSection = section;
      u._movedVersion = version;
      u._movedDevKey = finalDevKey;
      movedCount += 1;

      if (!SIGNAL_HINTS[u.signal]) {
        SIGNAL_HINTS[u.signal] = {
          type,
          device_class: hint.device_class || "",
          unit: hint.unit || "",
          state_class: hint.state_class || "",
          category: hint.category || "main",
          name: hint.name || u.signal,
          description: description || "Добавлено из инбокса.",
        };
      }
    }

    this.markDirty();
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      await this._importSaveSignalHints(null);
      this._setStatus("✓", "ok");
    } catch (e) {
      console.warn("Не удалось сохранить базу устройств после массового переноса:", e);
      this._setStatus("✕", "err");
    }
    alert(`Перенесено: ${movedCount}`);
    this.renderContent();
  },

  _importOpenMovedDevice(idx) {
    const p = this._importParsed;
    const u = p && p.unknownKeys ? p.unknownKeys[idx] : null;
    if (!u || !u._movedDevKey) return;
    this.currentTab = "devices";
    this.currentView = null;
    this.openDevice(u._movedDevKey);
  },

  renderImportPreviewPage() {
    const p = this._importParsed;
    if (!p) return this.renderImportInboxPage();

    const st = this._importStatus(p);
    const targetDev = st.targetDev;

    const deviceKeys = Object.keys(this.manifest || {}).filter(k => !k.startsWith("_"));
    const deviceOptions = ["__new__", ...deviceKeys];
    const deviceLabels = {
      "__new__": `создать новое (${p.modelKey || p.model || "ujin_device"})`,
      ...Object.fromEntries(deviceKeys.map(k => [k, `${k} — ${(this.manifest[k].device_name || "")}`])),
    };

    const deviceSelHtml = `
      <div class="field"><label>Устройство</label>
        <select onchange="this.getRootNode().host._importSetTargetDevice(this.value)">
          ${deviceOptions.map(k => `<option value="${esc(k)}" ${k === targetDev ? "selected" : ""}>${esc(deviceLabels[k] || k)}</option>`).join("")}
        </select>
      </div>
    `;

    const devForVersions = st.deviceExists ? this.manifest[targetDev] : null;
    const versions = devForVersions ? ["base", ...Object.keys(devForVersions.versions || {})] : ["base"];

    const draft = st.needCreateDevice ? this._newDeviceDraft(p) : null;
    const moduleConflict = p.m && this.manifest?._modules && this.manifest._modules[p.m]
      && this.manifest._modules[p.m] !== targetDev;

    const newDevForm = draft ? `
      <div class="row"><label>device_name</label>
        <input type="text" value="${esc(draft.name)}" placeholder="имя устройства"
          onchange="this.getRootNode().host._importSetNewDevName(this.value)">
      </div>
      <div class="row"><label>model</label>
        <input type="text" value="${esc(draft.model)}" placeholder="модель"
          onchange="this.getRootNode().host._importSetNewModel(this.value)">
      </div>
      ${p.m ? `<div class="hint">Дочернее устройство: модель подставлена из кода модуля (${esc(p.m)}),
        код будет зарегистрирован в _modules${moduleConflict ? ` — сейчас он привязан к «${esc(this.manifest._modules[p.m])}», при сохранении будет подтверждение` : ""}.</div>` : ""}
    ` : "";

    const actionRows = (p.actions || []).map((a, idx) => {
      let label = "известный";
      if (a.kind === "create_template") {
        label = this.manifest?._templates?.[a.tplKey] ? "шаблон уже есть" : "создать шаблон";
      }
      const defaultSection = a._section || SECTION_BY_TYPE[(a.spec && a.spec.type) || ""] || "sensors";
      const verSel = renderSelect(
        versions,
        a._version || p.ver || "base",
        `this.getRootNode().host._importSetActionVersion(${idx}, this.value)`
      );

      const descInput = a.kind === "create_template" ? `
        <input type="text" value="${esc(a._description || (a.spec && a.spec.description) || "")}"
          placeholder="описание для базы ключей"
          onchange="this.getRootNode().host._importSetActionDescription(${idx}, this.value)"
          style="flex:1; min-width:180px;">
      ` : "";

      const needBase = a.kind === "known" && !SIGNAL_HINTS[a.signal];
      const baseFill = needBase ? `
        <div style="flex-basis:100%; display:flex; flex-wrap:wrap; gap:6px; margin-top:4px; padding:6px; background:#fff8e1; border-radius:6px;">
          <span class="badge unclear">нет в базе ключей</span>
          ${renderSelect(TYPES_LIST, a._base_type || "sensor", `this.getRootNode().host._importSetKnownBase(${idx},'type',this.value)`)}
          <input type="text" value="${esc(a._base_name || "")}" placeholder="название"
            onchange="this.getRootNode().host._importSetKnownBase(${idx},'name',this.value)" style="width:140px;">
          <input type="text" value="${esc(a._base_description || "")}" placeholder="описание"
            onchange="this.getRootNode().host._importSetKnownBase(${idx},'description',this.value)" style="flex:1; min-width:160px;">
          <button class="small primary" onclick="this.getRootNode().host._importAddKnownToBase(${idx})">в базу ключей</button>
        </div>` : "";

      return `
        <div class="kv-row" style="flex-wrap:wrap; gap:6px;">
          <span class="kv-key">${esc(a.signal)}</span>
          <span class="kv-val">${esc(JSON.stringify(a.value))}</span>
          <span class="badge">${label}</span>
          <span class="hint">→ секция: ${esc(defaultSection)}</span>
          <span class="hint">версия:</span>${verSel}
          ${descInput}
          ${baseFill}
        </div>
      `;
    }).join("") || `<div class="hint">нет</div>`;

    const unknownRows = (p.unknownKeys || []).map((u, idx) => {
      const hint = SIGNAL_HINTS[u.signal] || {};
      const moved = !!u._moved;
      const curSection = u._moved ? u._movedSection : (u._section || SECTION_BY_TYPE[hint.type] || "sensors");
      const curVersion = u._moved ? u._movedVersion : (u._version || p.ver || "base");
      const pendingSection = u._pendingSection || curSection;
      const pendingVersion = u._pendingVersion || curVersion;
      const pendingType = u._pendingType || u._type || hint.type || "sensor";
      const pendingDescription = u._pendingDescription || u._description || hint.description || "";
      const pendingDisabled = u._pendingDisabled !== undefined
        ? !!u._pendingDisabled
        : !!(u._disabled || hint.disabled || false);

      const typeSel = renderSelect(
        TYPES_LIST,
        pendingType,
        `this.getRootNode().host._importSetUnknownDraft(${idx}, 'type', this.value)`
      );
      const secSel = renderSelect(
        SECTIONS,
        pendingSection,
        `this.getRootNode().host._importSetUnknownDraft(${idx}, 'section', this.value)`
      );
      const verSel = renderSelect(
        versions,
        pendingVersion,
        `this.getRootNode().host._importSetUnknownDraft(${idx}, 'version', this.value)`
      );
      const descInput = `
        <input type="text" value="${esc(pendingDescription)}"
          placeholder="описание для базы ключей"
          onchange="this.getRootNode().host._importSetUnknownDraft(${idx}, 'description', this.value)"
          style="flex:1; min-width:180px;">
      `;

      const statusText = moved
        ? `добавлено → ${u._movedDevKey || "?"} / ${curSection} / ${curVersion}`
        : "не обработан";
      const statusClass = moved ? "badge usage" : "badge unclear";

      const needBase = !SIGNAL_HINTS[u.signal];
      const baseFill = needBase ? `
        <span class="badge unclear">нет в базе ключей</span>
        <input type="text" value="${esc(u._base_name || "")}" placeholder="название"
          onchange="this.getRootNode().host._importSetUnknownBase(${idx}, 'name', this.value)" style="width:140px;">
        <button class="small primary" onclick="this.getRootNode().host._importAddUnknownToBase(${idx})">в базу ключей</button>
      ` : "";

      const disabledCb = `
        <label style="display:inline-flex; align-items:center; gap:4px; font-size:12px; color:#5c6b7a;">
          <input type="checkbox" ${pendingDisabled ? "checked" : ""}
            onchange="this.getRootNode().host._importSetUnknownDraft(${idx}, 'disabled', this.checked)">
          не создавать сущность
        </label>
      `;

      return `
        <div class="kv-row" style="flex-wrap:wrap; gap:6px;">
          <span class="kv-key">${esc(u.signal)}</span>
          <span class="kv-val">${esc(JSON.stringify(u.value))}</span>
          <span class="${statusClass}">${esc(statusText)}</span>
          <span class="hint">тип:</span>${typeSel}
          <span class="hint">секция:</span>${secSel}
          <span class="hint">версия:</span>${verSel}
          ${descInput}
          ${baseFill}
          ${disabledCb}
          <button class="small primary" onclick="this.getRootNode().host._importMoveUnknown(${idx})">перенести</button>
          ${moved ? `<button class="small" onclick="this.getRootNode().host._importOpenMovedDevice(${idx})">открыть устройство</button>` : ""}
        </div>
      `;
    }).join("") || `<div class="hint">нет</div>`;

    let btnText = "Применить";
    if (st.needCreateDevice && !st.needCreateTemplates && !st.unknown.length && !st.needModule) {
      btnText = "Создать устройство";
    } else if (!st.needCreateDevice && (st.needCreateTemplates || st.unknown.length || st.needModule)) {
      btnText = "Дополнить устройство";
    } else if (st.needCreateDevice && (st.needCreateTemplates || st.unknown.length || st.needModule)) {
      btnText = "Создать и дополнить";
    } else if (!st.hasChanges) {
      btnText = "Изменений нет";
    }

    const deviceStatus = st.deviceExists ? "уже есть в базе (дополнить)" : "новое (создать)";
    const movableCount = (p.unknownKeys || []).filter(u => !u._moved).length;

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.openImportInbox()">← Назад</button>
          <span class="page-title">Предпросмотр импорта: ${esc(p.fileName)}</span>
          <button class="small primary" ${st.hasChanges ? "" : "disabled"} onclick="this.getRootNode().host._importApply()">${btnText}</button>
        </div>

        <div class="meta-block">
          <div class="meta-title">Устройство</div>
          <div class="row"><label>serial</label><span>${esc(p.serial || "—")}</span></div>
          <div class="row"><label>model</label><span>${esc(p.model || "—")}</span></div>
          <div class="row"><label>ключ из файла</label><span>${esc(p.modelKey || "—")}</span></div>
          <div class="row"><label>состояние</label><span>${deviceStatus}</span></div>
          ${deviceSelHtml}
          ${newDevForm}
          <div class="row"><label>m (код)</label><span>${esc(p.m || "—")}</span></div>
          <div class="row"><label>controller</label><span>${esc(p.controller || "—")}</span></div>
          <div class="row"><label>controller_model</label><span>${esc(p.controllerModel || "—")}</span></div>
          <div class="row"><label>ver</label><span>${esc(p.ver || "—")}</span></div>
          <div class="row"><label>дочернее (m)</label><span>${p.isChild ? "да" : "нет"}</span></div>
        </div>

        <div class="meta-block">
          <div class="meta-title">Сигналы (${st.known.length} известных, ${st.newTemplates.length} новых)</div>
          ${actionRows}
        </div>

        <div class="meta-block">
          <div class="meta-title">Неописанные сигналы: ${(p.unknownKeys || []).length}</div>
          <div class="hint" style="margin-bottom:4px;">
            Для каждого сигнала выберите тип/секцию/версию (и при необходимости отметьте «не создавать сущность»)
            и нажмите «перенести» — он сразу добавится в устройство и база сохранится.
            Не нажатые сигналы при «Применить» не добавляются.
          </div>
          ${movableCount > 0 ? `
            <div style="margin-bottom:6px;">
              <button class="small primary" onclick="this.getRootNode().host._importMoveAllUnknown()">
                перенести все неописанные (${movableCount})
              </button>
            </div>
          ` : ""}
          ${unknownRows}
        </div>
      </div>
    `;
  },

  _collectNewHintsFromActions(p) {
    const added = {};
    for (const a of p.actions || []) {
      if (a.kind !== "create_template") continue;
      const signal = a.signal;
      if (!signal) continue;
      if (SIGNAL_HINTS[signal]) continue;
      const spec = a.spec || {};
      const entry = {
        type: spec.type || "sensor",
        device_class: spec.device_class || "",
        unit: spec.unit || "",
        state_class: spec.state_class || "",
        category: spec.category || "main",
        name: spec.name || signal,
        description: a._description || spec.description || "",
      };
      SIGNAL_HINTS[signal] = entry;
      added[signal] = entry;
    }
    return added;
  },

  async _importSaveSignalHints(added) {
    try {
      await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
    } catch (e) {
      console.warn("Не удалось сохранить базу сигналов:", e);
    }
  },

  async _importApply() {
    const p = this._importParsed;
    if (!p || !this.manifest) return;

    if (!this.manifest._templates) this.manifest._templates = {};
    if (!this.manifest._modules) this.manifest._modules = {};

    const targetDev = this._importTargetDevice || "__new__";
    const draft = this._newDeviceDraft(p);
    const deviceExists = targetDev !== "__new__" && !!this.manifest[targetDev];
    const finalDevKey = deviceExists ? targetDev : (p.modelKey || normalizeKey(draft.model) || "ujin_device");

    for (const a of p.actions) {
      if (a.kind !== "create_template") continue;
      if (!this.manifest._templates[a.tplKey]) {
        const tpl = { type: a.spec.type, signal: a.signal };
        if (a.spec.name) tpl.name = a.spec.name;
        if (a.spec.device_class) tpl.device_class = a.spec.device_class;
        if (a.spec.unit) tpl.unit = a.spec.unit;
        if (a.spec.state_class) tpl.state_class = a.spec.state_class;
        if (a.spec.category) tpl.category = a.spec.category;
        if (a.role) tpl.role = a.role;
        this.manifest._templates[a.tplKey] = tpl;
      }
    }

    if (p.m && finalDevKey) this._importRegisterModule(p, finalDevKey);

    const dev = this._ensureDeviceForKey(finalDevKey, draft.name);
    if (!deviceExists) dev.model = draft.model;

    const knownBySignal = new Map();
    for (const [k, tpl] of Object.entries(this.manifest._templates)) {
      if (tpl && tpl.signal && !knownBySignal.has(tpl.signal)) knownBySignal.set(tpl.signal, k);
    }

    const existingSignalsByContainer = new Map();
    const signalsFor = (container) => {
      if (existingSignalsByContainer.has(container)) return existingSignalsByContainer.get(container);
      const set = new Set();
      for (const sec of Object.keys(container)) {
        const list = container[sec];
        if (!Array.isArray(list)) continue;
        for (const ref of list) {
          if (typeof ref === "string") {
            const tpl = this.manifest._templates[ref];
            if (tpl && tpl.signal) set.add(tpl.signal);
          } else if (ref && ref.signal) {
            set.add(ref.signal);
          }
        }
      }
      existingSignalsByContainer.set(container, set);
      return set;
    };

    for (const a of p.actions) {
      const tplKey = a.kind === "create_template" ? a.tplKey : (a.tplKey || knownBySignal.get(a.signal));
      if (!tplKey) continue;
      const tpl = this.manifest._templates[tplKey];
      if (!tpl) continue;

      const container = this._getContainer(dev, a._version, p.ver);
      const existingSignals = signalsFor(container);
      if (existingSignals.has(a.signal)) continue;

      if (a.role && !tpl.role) tpl.role = a.role;

      const sec = a._section || SECTION_BY_TYPE[tpl.type] || "sensors";
      if (!container[sec]) container[sec] = [];
      if (!container[sec].includes(tplKey)) {
        container[sec].push(tplKey);
        existingSignals.add(a.signal);
      }
    }

    const addedByActions = this._collectNewHintsFromActions(p);

    this._importMarkImported(p.fileName);

    this.markDirty();
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      await this._importSaveSignalHints(addedByActions);
      this._setStatus("✓", "ok");
    } catch (e) {
      console.warn("Не удалось сохранить базу устройств после импорта:", e);
      this._setStatus("✕", "err");
    }
    this.openImportInbox();
  },

  _importMarkImported(fileName) {
    if (!fileName) return;
    this._hass.callApi("GET", `ujin/inbox?name=${encodeURIComponent(fileName)}`)
      .then(res => {
        const content = res && res.content;
        if (!content || typeof content !== "object") return;
        content.imported = true;
        return this._hass.callApi("POST", "ujin/inbox", {
          name: fileName,
          content: content,
        });
      })
      .catch(e => console.warn("Не удалось пометить imported:", e));
  },

  // =========================================================================
  // Выгрузка/загрузка шаблонов
  // =========================================================================

  _tplExportDateStamp() {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  },

  openTemplateExport() {
    if (!this.manifest || !this.manifest._templates) {
      alert("Шаблоны не загружены.");
      return;
    }
    this.currentTab = "templates";
    this._tplExport = {
      mode: "all",
      selected: new Set(),
      error: "",
      search: "",
      typeFilter: "",
    };
    this.currentView = "template-export";
    this.renderContent();
  },

  _tplExportRenderList() {
    const el = this.shadowRoot && this.shadowRoot.getElementById("tpl-export-list");
    if (!el) return;
    const st = el.scrollTop || 0;
    el.innerHTML = this._renderTplExportRows();
    el.scrollTop = st;
  },

  _tplExportUpdateCounter() {
    const cnt = this.shadowRoot && this.shadowRoot.getElementById("tpl-export-count");
    if (cnt && this._tplExport) cnt.textContent = String(this._tplExport.selected.size);
    const btn = this.shadowRoot && this.shadowRoot.getElementById("tpl-export-btn");
    if (btn && this._tplExport) {
      btn.disabled = this._tplExport.mode === "selected" && this._tplExport.selected.size === 0;
    }
  },

  _tplExportRerenderKeepScroll() {
    this._tplExportRenderList();
    this._tplExportUpdateCounter();
  },

  _tplExportSearchInput(value) {
    if (!this._tplExport) return;
    this._tplExport.search = value || "";
    this._tplExportRerenderKeepScroll();
  },

  _tplExportTypeFilter(value) {
    if (!this._tplExport) return;
    this._tplExport.typeFilter = value || "";
    this._tplExportRerenderKeepScroll();
  },

  _tplExportSetMode(mode) {
    if (!this._tplExport) return;
    this._tplExport.mode = mode === "selected" ? "selected" : "all";
    this.renderContent();
  },

  _tplExportToggle(key) {
    if (!this._tplExport) return;
    if (this._tplExport.selected.has(key)) this._tplExport.selected.delete(key);
    else this._tplExport.selected.add(key);
    this._tplExportRerenderKeepScroll();
  },

  _tplExportSelectAll() {
    if (!this._tplExport) return;
    const keys = Object.keys(this.manifest._templates || {});
    this._tplExport.selected = new Set(keys);
    this._tplExportRerenderKeepScroll();
  },

  _tplExportClear() {
    if (!this._tplExport) return;
    this._tplExport.selected = new Set();
    this._tplExportRerenderKeepScroll();
  },

  _bindTemplateExportPage() {
  },

  _renderTplExportRows() {
    const ex = this._tplExport || { mode: "all", selected: new Set() };
    const templates = this.manifest._templates || {};
    const q = (ex.search || "").toLowerCase();
    const tf = ex.typeFilter || "";

    const keys = Object.keys(templates)
      .filter((key) => {
        const tpl = templates[key] || {};
        if (tf && (tpl.type || "") !== tf) return false;
        if (!q) return true;
        const hay = `${key} ${tpl.signal || ""} ${tpl.type || ""} ${tpl.name || ""} ${tpl.name_key || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort();

    if (keys.length === 0) {
      return `<div class="hint" style="padding:8px;">Нет подходящих шаблонов.</div>`;
    }

    return keys.map((key) => {
      const tpl = templates[key] || {};
      const usage = this._templateUsage(key).length;
      const checked = ex.selected.has(key);
      const typeBadge = tpl.type ? `<span class="badge">${esc(tpl.type)}</span>` : "";
      return `
        <div class="pick-row" style="cursor:pointer;" onclick="this.getRootNode().host._tplExportToggle('${esc(key)}')">
          <input type="checkbox" ${checked ? "checked" : ""} onclick="event.stopPropagation(); this.getRootNode().host._tplExportToggle('${esc(key)}')">
          <span class="name">${esc(key)}</span>
          <span class="sig">${esc(tpl.signal || "—")}</span>
          <span class="type">${typeBadge}<span class="badge usage">×${usage}</span></span>
        </div>
      `;
    }).join("");
  },

  renderTemplateExportPage() {
    const ex = this._tplExport || { mode: "all", selected: new Set(), search: "", typeFilter: "" };
    const templates = this.manifest._templates || {};
    const total = Object.keys(templates).length;
    const selectedCount = ex.selected.size;
    const canExportSelected = ex.mode === "all" || selectedCount > 0;

    const typeOptions = ["", ...TYPES];
    const typeSel = renderSelect(
      typeOptions,
      ex.typeFilter || "",
      `this.getRootNode().host._tplExportTypeFilter(this.value)`
    );

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Выгрузка шаблонов</span>
          <button id="tpl-export-btn" class="small primary" ${canExportSelected ? "" : "disabled"}
            onclick="this.getRootNode().host.exportTemplates(${ex.mode === "all" ? "null" : "Array.from(this.getRootNode().host._tplExport.selected)"})">
            Выгрузить
          </button>
        </div>

        <div class="meta-block">
          <div class="meta-title">Что выгрузить</div>
          <div class="row">
            <label>Режим</label>
            <select onchange="this.getRootNode().host._tplExportSetMode(this.value)">
              <option value="all" ${ex.mode === "all" ? "selected" : ""}>Все шаблоны (${total})</option>
              <option value="selected" ${ex.mode === "selected" ? "selected" : ""}>Только выбранные</option>
            </select>
          </div>
          <div class="hint">
            Выгрузка не изменяет базу. Имя файла: <code>ujin-templates-${esc(this._tplExportDateStamp())}.json</code>
            ${ex.mode === "selected" ? ` (выбрано: <span id="tpl-export-count">${selectedCount}</span>)` : ""}
          </div>
        </div>

        ${ex.mode === "selected" ? `
          <div class="meta-block">
            <div class="meta-title">Выбор шаблонов</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:6px;">
              <button class="small" onclick="this.getRootNode().host._tplExportSelectAll()">выбрать все</button>
              <button class="small" onclick="this.getRootNode().host._tplExportClear()">снять выделение</button>
              <input class="search-input" style="flex:1; min-width:180px; margin:0;" type="text"
                placeholder="Поиск по ключу / signal / типу / названию..."
                value="${esc(ex.search || "")}"
                oninput="this.getRootNode().host._tplExportSearchInput(this.value)">
              <div style="min-width:150px;">${typeSel}</div>
            </div>
            <div class="list-scroll" id="tpl-export-list">${this._renderTplExportRows()}</div>
          </div>
        ` : ""}
      </div>
    `;
  },

  exportTemplates(selectedKeys) {
    if (!this.manifest || !this.manifest._templates) return;
    const templates = this.manifest._templates;
    const allKeys = Object.keys(templates);
    const keys = Array.isArray(selectedKeys) ? selectedKeys : allKeys;
    const part = Array.isArray(selectedKeys);

    if (part && keys.length === 0) {
      alert("Не выбрано ни одного шаблона.");
      return;
    }

    const outTemplates = {};
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(templates, k)) {
        outTemplates[k] = templates[k];
      }
    }

    const payload = {
      ujin_templates: TPL_FORMAT_VERSION,
      exported_at: new Date().toISOString(),
      templates: outTemplates,
    };

    const fileName = part
      ? `ujin-templates-${this._tplExportDateStamp()}-part.json`
      : `ujin-templates-${this._tplExportDateStamp()}.json`;

    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._tplExport = null;
      this.currentView = null;
      this._setStatus("✓", "ok");
      this.renderContent();
    } catch (e) {
      alert("Не удалось выгрузить шаблоны: " + (e.message || e));
    }
  },

  openTemplateImport() {
    if (!this.manifest || !this.manifest._templates) {
      alert("База не загружена.");
      return;
    }
    this.currentTab = "templates";
    this._tplImport = {
      fileName: "",
      raw: null,
      records: [],
      strategy: "skip",
      error: "",
      warnings: [],
      total: 0,
      newCount: 0,
      conflictCount: 0,
      invalidCount: 0,
      summaryReady: false,
    };
    this.currentView = "template-import";
    this.renderContent();
  },

  _bindTemplateImportPage() {
  },

  renderTemplateImportPage() {
    const imp = this._tplImport || {};
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Загрузка шаблонов из файла</span>
        </div>

        <div class="meta-block">
          <div class="meta-title">Файл шаблонов</div>
          <div class="hint" style="margin-bottom:8px;">
            Выберите JSON-файл выгрузки шаблонов (формат <code>ujin_templates</code>, до 5 МБ).
          </div>
          <button class="small primary" onclick="this.getRootNode().host._tplImportPickFile()">Выбрать файл…</button>
          ${imp.fileName ? `<div class="hint" style="margin-top:6px;">Выбран: <b>${esc(imp.fileName)}</b></div>` : ""}
          ${imp.error ? `<div class="form-error">${esc(imp.error)}</div>` : ""}
        </div>
      </div>
    `;
  },

  _tplImportPickFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > TPL_IMPORT_MAX_BYTES) {
        this._tplImport.error = `Файл слишком большой (${file.size} байт, максимум ${TPL_IMPORT_MAX_BYTES}).`;
        this.renderContent();
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this._tplImportParse(String(reader.result || ""), file.name);
      };
      reader.onerror = () => {
        this._tplImport.error = "Не удалось прочитать файл.";
        this.renderContent();
      };
      reader.readAsText(file);
    };
    input.click();
  },

  _tplImportParse(text, fileName) {
    const imp = this._tplImport;
    if (!imp) return;
    imp.fileName = fileName || "";
    imp.error = "";
    imp.warnings = [];

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      imp.error = "Ошибка разбора JSON: " + (e.message || e);
      imp.summaryReady = false;
      this.renderContent();
      return;
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      imp.error = "Не похоже на файл шаблонов UJIN: ожидается JSON-объект.";
      imp.summaryReady = false;
      this.renderContent();
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(data, "templates")) {
      imp.error = "Не похоже на файл шаблонов UJIN: нет поля templates.";
      imp.summaryReady = false;
      this.renderContent();
      return;
    }

    const ver = data.ujin_templates;
    if (ver === undefined || ver === null) {
      imp.warnings.push("Устаревший формат: нет поля ujin_templates — интерпретируем как версию 1.");
    } else if (typeof ver !== "number" || !isFinite(ver)) {
      imp.error = "Некорректное поле ujin_templates (ожидается число).";
      imp.summaryReady = false;
      this.renderContent();
      return;
    } else if (ver > TPL_FORMAT_VERSION) {
      imp.error = `Формат создан более новой версией редактора (ujin_templates=${ver}, поддерживается до ${TPL_FORMAT_VERSION}).`;
      imp.summaryReady = false;
      this.renderContent();
      return;
    }

    const tpls = data.templates;
    if (!tpls || typeof tpls !== "object" || Array.isArray(tpls)) {
      imp.error = "Поле templates должно быть объектом «ключ → шаблон».";
      imp.summaryReady = false;
      this.renderContent();
      return;
    }

    const existing = this.manifest._templates || {};
    const records = [];
    let newCount = 0, conflictCount = 0, invalidCount = 0;

    const reserved = new Set(Object.keys(existing));
    for (const k of Object.keys(tpls)) reserved.add(k);
    imp._reservedNames = reserved;

    for (const key of Object.keys(tpls)) {
      const rec = tpls[key];
      const val = this._tplValidateRecord(key, rec);
      if (!val.valid) {
        invalidCount += 1;
        records.push({ key, record: rec, status: "invalid", reason: val.reason });
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(existing, key)) {
        conflictCount += 1;
        records.push({
          key,
          record: rec,
          existing: existing[key],
          status: "conflict",
          reason: "",
        });
      } else {
        newCount += 1;
        records.push({ key, record: rec, status: "new", reason: "" });
      }
    }

    imp.raw = data;
    imp.records = records;
    imp.total = records.length;
    imp.newCount = newCount;
    imp.conflictCount = conflictCount;
    imp.invalidCount = invalidCount;
    imp.summaryReady = true;
    this.currentView = "template-import-preview";
    this.renderContent();
  },

  _tplValidateRecord(key, rec) {
    if (typeof key !== "string" || !key) {
      return { valid: false, reason: "пустой ключ" };
    }
    if (!TPL_KEY_RE.test(key)) {
      return { valid: false, reason: "ключ содержит пробелы или начинается с точки" };
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
      return { valid: false, reason: "запись шаблона не объект" };
    }
    const type = rec.type;
    if (!type || typeof type !== "string" || !TYPES.includes(type)) {
      return { valid: false, reason: `неизвестный type: ${String(type)}` };
    }
    if (!(type in TYPE_TO_DOMAIN)) {
      return { valid: false, reason: `тип ${type} не поддерживается редактором` };
    }
    if (rec.device_class && !isDeviceClassAllowed(type, rec.device_class)) {
      return {
        valid: false,
        reason: `device_class «${String(rec.device_class)}» не совместим с типом ${type}`,
      };
    }
    if (rec.features !== undefined) {
      const f = rec.features;
      const ok = (f && typeof f === "object" && !Array.isArray(f)) || Array.isArray(f);
      if (!ok) return { valid: false, reason: "features должен быть объектом (или массивом)" };
    }
    if (rec.value_map !== undefined) {
      const vm = rec.value_map;
      if (!vm || typeof vm !== "object" || Array.isArray(vm)) {
        return { valid: false, reason: "value_map должен быть объектом" };
      }
    }
    if (rec.options !== undefined) {
      const opts = rec.options;
      if (!Array.isArray(opts)) {
        return { valid: false, reason: "options должен быть массивом" };
      }
      for (const o of opts) {
        if (!o || typeof o !== "object" || Array.isArray(o)) {
          return { valid: false, reason: "элемент options должен быть объектом {value,label}" };
        }
      }
    }
    return { valid: true, reason: "" };
  },

  _tplImportSetStrategy(strategy) {
    if (!this._tplImport) return;
    this._tplImport.strategy = strategy;
    this.renderContent();
  },

  _tplImportResolveName(baseKey) {
    const existing = this.manifest._templates || {};
    const reserved = (this._tplImport && this._tplImport._reservedNames) || new Set();
    const isFree = (k) => !Object.prototype.hasOwnProperty.call(existing, k) && !reserved.has(k);

    if (isFree(baseKey)) return baseKey;
    let candidate = `${baseKey}-import`;
    if (isFree(candidate)) {
      reserved.add(candidate);
      return candidate;
    }
    let n = 2;
    while (!isFree(`${baseKey}-import-${n}`)) n += 1;
    const finalKey = `${baseKey}-import-${n}`;
    reserved.add(finalKey);
    return finalKey;
  },

  _tplShortValue(v) {
    if (v === undefined) return "—";
    let s;
    try {
      s = typeof v === "string" ? v : JSON.stringify(v);
    } catch {
      s = String(v);
    }
    if (s === undefined) s = "—";
    return s.length > 80 ? s.slice(0, 77) + "…" : s;
  },

  _tplDiffRecords(existing, incoming) {
    const ex = (existing && typeof existing === "object") ? existing : {};
    const inc = (incoming && typeof incoming === "object") ? incoming : {};
    const fields = Array.from(new Set([...Object.keys(ex), ...Object.keys(inc)])).sort();
    const diffs = [];
    for (const f of fields) {
      const hasEx = Object.prototype.hasOwnProperty.call(ex, f);
      const hasInc = Object.prototype.hasOwnProperty.call(inc, f);
      const a = hasEx ? ex[f] : undefined;
      const b = hasInc ? inc[f] : undefined;
      let same = false;
      if (hasEx && hasInc) {
        try { same = JSON.stringify(a) === JSON.stringify(b); }
        catch { same = String(a) === String(b); }
      }
      if (same) continue;
      diffs.push({
        field: f,
        existing: hasEx ? this._tplShortValue(a) : "— (нет)",
        incoming: hasInc ? this._tplShortValue(b) : "— (нет)",
      });
    }
    return diffs;
  },

  _tplRenderConflictBlock(r) {
    const diffs = this._tplDiffRecords(r.existing, r.record);
    const exJson = JSON.stringify(r.existing || {}, null, 2);
    const incJson = JSON.stringify(r.record || {}, null, 2);

    const diffRows = diffs.map(d => `
      <tr>
        <td style="padding:2px 6px; font-family:monospace; font-size:11px;">${esc(d.field)}</td>
        <td style="padding:2px 6px; background:#fef2f2; color:#991b1b; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${esc(d.existing)}</td>
        <td style="padding:2px 6px; background:#ecfdf5; color:#065f46; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${esc(d.incoming)}</td>
      </tr>
    `).join("");

    return `
      <details style="margin:4px 0 8px 0;" open>
        <summary style="cursor:pointer; font-size:12px; color:#92400e;">
          Конфликт: существующий и загружаемый отличаются (${diffs.length} полей) — показать
        </summary>
        <div style="display:flex; gap:12px; flex-wrap:wrap; margin-top:6px;">
          <div style="flex:1; min-width:240px;">
            <div class="hint" style="margin-bottom:2px; color:#991b1b;"><b>Существующий</b></div>
            <pre style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:220px; overflow:auto; margin:0; white-space:pre;">${esc(exJson)}</pre>
          </div>
          <div style="flex:1; min-width:240px;">
            <div class="hint" style="margin-bottom:2px; color:#065f46;"><b>Загружаемый</b></div>
            <pre style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:220px; overflow:auto; margin:0; white-space:pre;">${esc(incJson)}</pre>
          </div>
        </div>
        ${diffs.length ? `
          <div style="margin-top:6px; overflow-x:auto;">
            <table style="border-collapse:collapse; width:100%; font-size:11px;">
              <thead>
                <tr style="background:#eef2f6;">
                  <th style="text-align:left; padding:2px 6px;">поле</th>
                  <th style="text-align:left; padding:2px 6px;">существующий</th>
                  <th style="text-align:left; padding:2px 6px;">загружаемый</th>
                </tr>
              </thead>
              <tbody>${diffRows}</tbody>
            </table>
          </div>
        ` : `<div class="hint" style="margin-top:6px;">Записи идентичны по содержимому.</div>`}
      </details>
    `;
  },

  renderTemplateImportPreviewPage() {
    const imp = this._tplImport;
    if (!imp || !imp.summaryReady) return this.renderTemplateImportPage();

    const strategy = imp.strategy || "skip";
    const rows = imp.records.map((r) => {
      let badge = "";
      let keyOut = r.key;
      if (r.status === "new") badge = `<span class="badge usage">новый</span>`;
      else if (r.status === "conflict") {
        if (strategy === "replace") badge = `<span class="badge unclear">заменит</span>`;
        else if (strategy === "rename") {
          keyOut = this._tplImportResolveName(r.key);
          badge = `<span class="badge unclear">→ ${esc(keyOut)}</span>`;
        } else badge = `<span class="badge">пропуск (конфликт)</span>`;
      } else if (r.status === "invalid") {
        badge = `<span class="badge err">невалиден: ${esc(r.reason)}</span>`;
      }
      const tpl = r.record || {};
      const conflictBlock = r.status === "conflict"
        ? this._tplRenderConflictBlock(r)
        : "";
      return `
        <div style="margin-bottom:6px;">
          <div class="pick-row" style="cursor:default;">
            <span class="name">${esc(keyOut)}</span>
            <span class="sig">${esc(tpl.signal || "—")} · ${esc(tpl.type || "")}</span>
            <span class="type">${badge}</span>
          </div>
          ${conflictBlock}
        </div>
      `;
    }).join("");

    const warningHtml = imp.warnings.length
      ? `<div style="background:#fde68a; color:#92400e; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:13px;">
          <b>Предупреждения:</b>
          <ul style="margin:4px 0 0 18px;">${imp.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
        </div>`
      : "";

    const invalidHtml = imp.invalidCount
      ? `<div class="hint" style="margin-top:6px;">Невалидные записи будут пропущены (${imp.invalidCount}).</div>`
      : "";

    const strategyUi = imp.conflictCount
      ? `
        <div class="meta-block">
          <div class="meta-title">Стратегия для конфликтов по ключу</div>
          <label style="display:block; margin-bottom:4px;">
            <input type="radio" name="tpl-imp-strategy" value="skip" ${strategy === "skip" ? "checked" : ""}
              onchange="this.getRootNode().host._tplImportSetStrategy('skip')">
            Пропустить (существующий шаблон не трогать)
          </label>
          <label style="display:block; margin-bottom:4px;">
            <input type="radio" name="tpl-imp-strategy" value="replace" ${strategy === "replace" ? "checked" : ""}
              onchange="this.getRootNode().host._tplImportSetStrategy('replace')">
            Заменить (записать загружаемую версию поверх)
          </label>
          <label style="display:block;">
            <input type="radio" name="tpl-imp-strategy" value="rename" ${strategy === "rename" ? "checked" : ""}
              onchange="this.getRootNode().host._tplImportSetStrategy('rename')">
            Переименовать (суффикс -import, -import-2, …)
          </label>
        </div>
      `
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.openTemplateImport()">← Назад</button>
          <span class="page-title">Предпросмотр загрузки шаблонов</span>
          <button class="small primary" ${imp.total > 0 ? "" : "disabled"}
            onclick="this.getRootNode().host._tplImportApply()">Загрузить</button>
        </div>

        ${warningHtml}

        <div class="meta-block">
          <div class="meta-title">Сводка</div>
          <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:13px;">
            <span>файл: <b>${esc(imp.fileName || "—")}</b></span>
            <span>всего: <b>${imp.total}</b></span>
            <span>новых: <b>${imp.newCount}</b></span>
            <span>конфликтов: <b>${imp.conflictCount}</b></span>
            <span>невалидных: <b>${imp.invalidCount}</b></span>
          </div>
          ${invalidHtml}
        </div>

        ${strategyUi}

        <div class="meta-block">
          <div class="meta-title">Записи</div>
          <div class="list-scroll" id="tpl-import-list">${rows || `<div class="hint" style="padding:8px;">Шаблонов в файле нет.</div>`}</div>
        </div>
      </div>
    `;
  },

  async _tplImportApply() {
    const imp = this._tplImport;
    if (!imp || !this.manifest) return;

    if (!this.manifest._templates) this.manifest._templates = {};

    try {
      this._lastTemplateImportSnapshot = JSON.parse(JSON.stringify(this.manifest._templates));
    } catch {
      this._lastTemplateImportSnapshot = null;
    }

    const strategy = imp.strategy || "skip";
    const result = {
      added: [],
      replaced: [],
      renamed: [],
      skipped: [],
      invalid: [],
      prevByName: {},
    };

    for (const r of imp.records) {
      if (r.status === "invalid") {
        result.invalid.push({ key: r.key, reason: r.reason });
        continue;
      }
      if (r.status === "new") {
        this.manifest._templates[r.key] = r.record;
        result.added.push(r.key);
        continue;
      }
      if (strategy === "skip") {
        result.skipped.push({ key: r.key, reason: "конфликт, стратегия «пропустить»" });
        continue;
      }
      if (strategy === "replace") {
        result.prevByName[r.key] = r.existing;
        this.manifest._templates[r.key] = r.record;
        result.replaced.push(r.key);
        continue;
      }
      if (strategy === "rename") {
        const newKey = this._tplImportResolveName(r.key);
        this.manifest._templates[newKey] = r.record;
        result.renamed.push({ from: r.key, to: newKey });
        continue;
      }
    }

    this.markDirty();
    const saved = await this.saveManifestOnly();

    this._tplImportResult = {
      ...result,
      saved,
      fileName: imp.fileName,
      snapshotAvailable: !!this._lastTemplateImportSnapshot,
      importedByName: Object.fromEntries(
        (imp.records || [])
          .filter(r => r.status === "new" || (strategy === "replace" && r.status === "conflict"))
          .map(r => [r.key, r.record])
      ),
    };
    this._tplImport = null;
    this.currentView = "template-import-result";
    this.renderContent();
  },

  _tplImportChangesHtml(res) {
    const importedByName = res.importedByName || {};
    const prevByName = res.prevByName || {};
    const items = [];

    for (const k of res.added) {
      const rec = importedByName[k];
      if (!rec) continue;
      items.push(`
        <details style="margin:4px 0;">
          <summary style="cursor:pointer; font-size:12px; color:#1f3b57;">
            <b>+ ${esc(k)}</b> (новый)
          </summary>
          <pre style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:200px; overflow:auto; margin:4px 0 0 0; white-space:pre;">${esc(JSON.stringify(rec, null, 2))}</pre>
        </details>
      `);
    }

    for (const k of res.replaced) {
      const rec = importedByName[k];
      if (!rec) continue;
      const prev = prevByName[k];
      const diffs = this._tplDiffRecords(prev, rec);
      const diffRows = diffs.map(d => `
        <tr>
          <td style="padding:2px 6px; font-family:monospace; font-size:11px;">${esc(d.field)}</td>
          <td style="padding:2px 6px; background:#fef2f2; color:#991b1b; font-family:monospace; font-size:11px;">${esc(d.existing)}</td>
          <td style="padding:2px 6px; background:#ecfdf5; color:#065f46; font-family:monospace; font-size:11px;">${esc(d.incoming)}</td>
        </tr>
      `).join("");
      items.push(`
        <details style="margin:4px 0;">
          <summary style="cursor:pointer; font-size:12px; color:#92400e;">
            <b>~ ${esc(k)}</b> (заменён, отличий: ${diffs.length})
          </summary>
          <div style="margin-top:4px; overflow-x:auto;">
            <table style="border-collapse:collapse; width:100%; font-size:11px;">
              <thead>
                <tr style="background:#eef2f6;">
                  <th style="text-align:left; padding:2px 6px;">поле</th>
                  <th style="text-align:left; padding:2px 6px;">было</th>
                  <th style="text-align:left; padding:2px 6px;">стало</th>
                </tr>
              </thead>
              <tbody>${diffRows}</tbody>
            </table>
          </div>
        </details>
      `);
    }

    if (items.length === 0) return "";
    return `
      <details style="margin-top:10px;">
        <summary style="cursor:pointer; font-weight:bold;">Показать изменения (${items.length})</summary>
        <div style="margin-top:6px;">${items.join("")}</div>
      </details>
    `;
  },

  renderTemplateImportResultPage() {
    const res = this._tplImportResult;
    if (!res) return this.renderTemplateImportPage();

    const skipped = res.skipped.map(s => `<li>${esc(s.key)} — ${esc(s.reason)}</li>`).join("");
    const invalid = res.invalid.map(s => `<li>${esc(s.key)} — ${esc(s.reason)}</li>`).join("");
    const renamed = res.renamed.map(s => `<li>${esc(s.from)} → ${esc(s.to)}</li>`).join("");
    const added = res.added.map(k => `<li>${esc(k)}</li>`).join("");
    const replaced = res.replaced.map(k => `<li>${esc(k)}</li>`).join("");

    const details = `
      <details style="margin-top:8px;">
        <summary>Подробности</summary>
        <div style="margin-top:6px;">
          <b>Добавлено (${res.added.length}):</b>${added ? `<ul style="margin:4px 0 0 18px;">${added}</ul>` : `<div class="hint">нет</div>`}
          <b>Заменено (${res.replaced.length}):</b>${replaced ? `<ul style="margin:4px 0 0 18px;">${replaced}</ul>` : `<div class="hint">нет</div>`}
          <b>Переименовано (${res.renamed.length}):</b>${renamed ? `<ul style="margin:4px 0 0 18px;">${renamed}</ul>` : `<div class="hint">нет</div>`}
          <b>Пропущено (${res.skipped.length}):</b>${skipped ? `<ul style="margin:4px 0 0 18px;">${skipped}</ul>` : `<div class="hint">нет</div>`}
          <b>Невалидные (${res.invalid.length}):</b>${invalid ? `<ul style="margin:4px 0 0 18px;">${invalid}</ul>` : `<div class="hint">нет</div>`}
        </div>
      </details>
    `;

    const saveStatus = res.saved
      ? `<div class="hint" style="color:#2e7d32;">База сохранена на диск.</div>`
      : `<div class="hint" style="color:#c0392b;">Не удалось сохранить базу — проверьте лог. Изменения остались в редакторе.</div>`;

    const undoBtn = res.snapshotAvailable
      ? `<button class="small danger" onclick="this.getRootNode().host._tplImportUndo()">Отменить загрузку</button>`
      : "";

    const undoHint = res.snapshotAvailable
      ? `<div class="hint" style="margin-top:4px;">
           «Отменить загрузку» возвращает шаблоны в редакторе к состоянию до загрузки;
           чтобы откатить и на диске — после отмены нажмите «Сохранить».
         </div>`
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.openTemplateImport()">← К загрузке</button>
          <span class="page-title">Загрузка шаблонов завершена</span>
          ${undoBtn}
        </div>

        <div class="meta-block">
          <div class="meta-title">Итог</div>
          <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:13px;">
            <span>файл: <b>${esc(res.fileName || "—")}</b></span>
            <span>добавлено: <b>${res.added.length}</b></span>
            <span>заменено: <b>${res.replaced.length}</b></span>
            <span>переименовано: <b>${res.renamed.length}</b></span>
            <span>пропущено: <b>${res.skipped.length}</b></span>
            <span>невалидных: <b>${res.invalid.length}</b></span>
          </div>
          ${saveStatus}
          ${undoHint}
          ${this._tplImportChangesHtml(res)}
          ${details}
        </div>
      </div>
    `;
  },

  _tplImportUndo() {
    if (!this._lastTemplateImportSnapshot) return;
    if (!confirm("Отменить последнюю загрузку шаблонов? Шаблоны в редакторе вернутся к состоянию до загрузки; чтобы откатить и на диске — после отмены нажмите «Сохранить».")) return;
    this.manifest._templates = this._lastTemplateImportSnapshot;
    this._lastTemplateImportSnapshot = null;
    this.markDirty();
    this._tplImportResult = null;
    this.currentView = null;
    this.currentTab = "templates";
    this.renderContent();
  },
};