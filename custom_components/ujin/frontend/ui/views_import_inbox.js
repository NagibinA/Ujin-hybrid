// ui/views_import_inbox.js
import { esc, renderSelect } from "./helpers.js";
import {
  parseInboxFile, normalizeKey, uniqueTemplateKey, isRawPacket, packetToInbox
} from "./import_parser.js";
import { SIGNAL_HINTS } from "./signal_hints.js";

const SECTIONS = [
  "sensors", "binary_sensors", "switches", "numbers", "selects",
  "buttons", "lights", "valves", "climate", "covers", "meters",
];

const TYPES_LIST = [
  "sensor", "binary_sensor", "switch", "number", "select",
  "button", "light", "valve", "climate", "cover",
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
  cover: "covers",
  meter: "meters",
};

export const importInboxViews = {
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
          При загрузке поддерживаются файлы инбокса и сырые пакеты (UDP JSON) — пакет будет преобразован.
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
      this._importTargetChangeOpen = false;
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

  _importToggleTargetChange() {
    this._importTargetChangeOpen = !this._importTargetChangeOpen;
    this.renderContent();
  },

  _importSetTargetDevice(value) {
    this._importTargetDevice = value;
    this._importTargetChangeOpen = false;
    this.renderContent();
  },

  _importSetNewDevName(value) { this._importNewDevName = value; },
  _importSetNewModel(value) { this._importNewModel = value; },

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
          let parsed;
          try { parsed = JSON.parse(text); } catch { parsed = null; }

          let content = parsed !== null ? parsed : text;
          let outName = file.name;
          let note = "";

          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            // Уже инбокс? (есть serial и data)
            const looksInbox = Object.prototype.hasOwnProperty.call(parsed, "data") &&
              (Object.prototype.hasOwnProperty.call(parsed, "serial") ||
               Object.prototype.hasOwnProperty.call(parsed, "model") ||
               Object.prototype.hasOwnProperty.call(parsed, "m"));
            if (looksInbox) {
              content = parsed;
            } else if (isRawPacket(parsed)) {
              const conv = packetToInbox(parsed);
              if (conv && conv.meta && conv.data) {
                const now = new Date().toISOString();
                content = {
                  ...conv.meta,
                  data: conv.data,
                  first_seen: now,
                  last_seen: now,
                  imported: false,
                };
                if (conv.meta.serial) {
                  const base = String(conv.meta.serial);
                  outName = `${base}.json`;
                }
                note = `Сырой пакет преобразован в инбокс${conv.meta.serial ? ` (${outName})` : ""}.`;
              } else {
                note = "Похоже на сырой пакет, но не удалось преобразовать — файл сохранён как есть.";
              }
            } else {
              note = "Файл не похож ни на инбокс, ни на сырой пакет — сохранён как есть; импорт может не сработать.";
            }
          } else if (typeof content === "string") {
            note = "Файл не JSON — сохранён как текст; импорт может не сработать.";
          }

          await this._hass.callApi("POST", "ujin/inbox", { name: outName, content });
          await this._bindImportInboxPage();
          if (note) alert(note);
        } catch (e) { alert("Ошибка загрузки: " + (e.message || e)); }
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
      targetDev, deviceExists, newTemplates, known, unknown, moduleExists,
      needCreateDevice: targetDev === "__new__",
      needCreateTemplates: newTemplates.length > 0,
      needModule: !!(p.m && !moduleExists),
      hasChanges: targetDev === "__new__" || newTemplates.length > 0 || unknown.length > 0 || !moduleExists,
    };
  },

  _importSetActionVersion(idx, value) {
    const a = this._importParsed?.actions?.[idx];
    if (a) a._version = value;
  },
  _importSetActionDescription(idx, value) {
    const a = this._importParsed?.actions?.[idx];
    if (a) a._description = value;
  },
  _importSetKnownBase(idx, field, value) {
    const a = this._importParsed?.actions?.[idx];
    if (a) a[`_base_${field}`] = value;
  },

  async _importAddKnownToBase(idx) {
    const a = this._importParsed?.actions?.[idx];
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
    const u = this._importParsed?.unknownKeys?.[idx];
    if (!u) return;
    if (field === "section") u._pendingSection = value;
    else if (field === "version") u._pendingVersion = value;
    else if (field === "description") u._pendingDescription = value;
    else if (field === "type") u._pendingType = value;
    else if (field === "disabled") u._pendingDisabled = !!value;
  },
  _importSetUnknownBase(idx, field, value) {
    const u = this._importParsed?.unknownKeys?.[idx];
    if (!u) return;
    u[`_base_${field}`] = value;
  },

  async _importAddUnknownToBase(idx) {
    const u = this._importParsed?.unknownKeys?.[idx];
    if (!u || !u.signal || SIGNAL_HINTS[u.signal]) return;
    const entry = {
      type: u._base_type || u._pendingType || u._type || "sensor",
      device_class: u._base_device_class || "",
      unit: u._base_unit || "",
      state_class: u._base_state_class || "",
      category: u._base_category || "main",
      name: u._base_name || u.signal,
      description: u._base_description || u._pendingDescription || "",
      cloud: !!u.cloud,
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
          lights: [], valves: [], climate: [], buttons: [], selects: [], covers: []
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
          lights: [], valves: [], climate: [], buttons: [], selects: [], covers: []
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
        lights: [], valves: [], climate: [], buttons: [], selects: [], covers: []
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
        if (u.cloud || hint.cloud) tpl.cloud = true;
        if (disabled) tpl.disabled = true;
        this.manifest._templates[tplKey] = tpl;
      }
    } else if (disabled && this.manifest._templates[tplKey]) {
      this.manifest._templates[tplKey].disabled = true;
    }

    const alreadyHas = (container[section] || []).some(ref =>
      (typeof ref === "string" && this.manifest._templates[ref] && this.manifest._templates[ref].signal === u.signal) ||
      (ref && ref.signal === u.signal));
    if (tplKey && !alreadyHas && !container[section].includes(tplKey)) container[section].push(tplKey);

    u._section = section; u._version = version; u._description = description;
    u._type = type; u._moved = true;
    u._movedSection = section; u._movedVersion = version; u._movedDevKey = finalDevKey;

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
        cloud: !!u.cloud,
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
    for (let i = 0; i < (p.unknownKeys || []).length; i++) if (!p.unknownKeys[i]._moved) idxList.push(i);
    if (idxList.length === 0) { alert("Нет необработанных неописанных сигналов."); return; }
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
          if (u.cloud || hint.cloud) tpl.cloud = true;
          if (disabled) tpl.disabled = true;
          this.manifest._templates[tplKey] = tpl;
        }
      } else if (disabled && this.manifest._templates[tplKey]) {
        this.manifest._templates[tplKey].disabled = true;
      }

      const alreadyHas = (container[section] || []).some(ref =>
        (typeof ref === "string" && this.manifest._templates[ref] && this.manifest._templates[ref].signal === u.signal) ||
        (ref && ref.signal === u.signal));
      if (tplKey && !alreadyHas && !container[section].includes(tplKey)) container[section].push(tplKey);

      u._section = section; u._version = version; u._description = description;
      u._type = type; u._moved = true;
      u._movedSection = section; u._movedVersion = version; u._movedDevKey = finalDevKey;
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
          cloud: !!u.cloud,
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
    const u = this._importParsed?.unknownKeys?.[idx];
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

    const deviceSelectHtml = `
      <select onchange="this.getRootNode().host._importSetTargetDevice(this.value)">
        ${deviceOptions.map(k => `<option value="${esc(k)}" ${k === targetDev ? "selected" : ""}>${esc(deviceLabels[k] || k)}</option>`).join("")}
      </select>
    `;

    const targetSummary = (() => {
      if (targetDev === "__new__") return "";
      const dev = this.manifest[targetDev] || {};
      return `
        <div class="row" style="align-items:center;">
          <label>Цель импорта:</label>
          <span style="flex:1; min-width:0;"><b>${esc(targetDev)}</b> — ${esc(dev.device_name || "")}</span>
          <button class="small" onclick="this.getRootNode().host._importToggleTargetChange()">
            ${this._importTargetChangeOpen ? "скрыть" : "изменить"}
          </button>
        </div>
      `;
    })();

    const targetSelectBlock = this._importTargetChangeOpen
      ? `<div class="row"><label>Перенаправить в:</label>${deviceSelectHtml}</div>`
      : "";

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
      <details style="margin-top:6px;">
        <summary style="cursor:pointer; font-size:12px; color:#1a6fd4;">или выбрать существующее устройство</summary>
        <div class="row" style="margin-top:6px;"><label>Устройство:</label>${deviceSelectHtml}</div>
      </details>
    ` : "";

    const actionRows = (p.actions || []).map((a, idx) => {
      let label = "известный";
      if (a.kind === "create_template") {
        label = this.manifest?._templates?.[a.tplKey] ? "шаблон уже есть" : "создать шаблон";
      }
      const defaultSection = a._section || SECTION_BY_TYPE[(a.spec && a.spec.type) || ""] || "sensors";
      const verSel = renderSelect(versions, a._version || p.ver || "base",
        `this.getRootNode().host._importSetActionVersion(${idx}, this.value)`);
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
      const cloudBadge = a.cloud ? `<span class="badge usage" title="доступно из облака">cloud</span>` : "";
      return `
        <div class="kv-row" style="flex-wrap:wrap; gap:6px;">
          <span class="kv-key">${esc(a.signal)}</span>
          <span class="kv-val">${esc(JSON.stringify(a.value))}</span>
          <span class="badge">${label}</span>
          ${cloudBadge}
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

      const typeSel = renderSelect(TYPES_LIST, pendingType, `this.getRootNode().host._importSetUnknownDraft(${idx}, 'type', this.value)`);
      const secSel = renderSelect(SECTIONS, pendingSection, `this.getRootNode().host._importSetUnknownDraft(${idx}, 'section', this.value)`);
      const verSel = renderSelect(versions, pendingVersion, `this.getRootNode().host._importSetUnknownDraft(${idx}, 'version', this.value)`);
      const descInput = `
        <input type="text" value="${esc(pendingDescription)}" placeholder="описание для базы ключей"
          onchange="this.getRootNode().host._importSetUnknownDraft(${idx}, 'description', this.value)"
          style="flex:1; min-width:180px;">
      `;
      const statusText = moved ? `добавлено → ${u._movedDevKey || "?"} / ${curSection} / ${curVersion}` : "не обработан";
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
      const cloudBadge = u.cloud ? `<span class="badge usage" title="доступно из облака">cloud</span>` : "";
      return `
        <div class="kv-row" style="flex-wrap:wrap; gap:6px;">
          <span class="kv-key">${esc(u.signal)}</span>
          <span class="kv-val">${esc(JSON.stringify(u.value))}</span>
          <span class="${statusClass}">${esc(statusText)}</span>
          ${cloudBadge}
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
    if (st.needCreateDevice && !st.needCreateTemplates && !st.unknown.length && !st.needModule) btnText = "Создать устройство";
    else if (!st.needCreateDevice && (st.needCreateTemplates || st.unknown.length || st.needModule)) btnText = "Дополнить устройство";
    else if (st.needCreateDevice && (st.needCreateTemplates || st.unknown.length || st.needModule)) btnText = "Создать и дополнить";
    else if (!st.hasChanges) btnText = "Изменений нет";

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
          ${p.source ? `<div class="row"><label>источник</label><span>${esc(p.source)}</span></div>` : ""}
          ${targetSummary}
          ${targetSelectBlock}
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
      if (!signal || SIGNAL_HINTS[signal]) continue;
      const spec = a.spec || {};
      const entry = {
        type: spec.type || "sensor",
        device_class: spec.device_class || "",
        unit: spec.unit || "",
        state_class: spec.state_class || "",
        category: spec.category || "main",
        name: spec.name || signal,
        description: a._description || spec.description || "",
        cloud: !!a.cloud,
      };
      SIGNAL_HINTS[signal] = entry;
      added[signal] = entry;
    }
    return added;
  },

  async _importSaveSignalHints(added) {
    try { await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS); }
    catch (e) { console.warn("Не удалось сохранить базу сигналов:", e); }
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
        if (a.cloud) tpl.cloud = true;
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
          } else if (ref && ref.signal) set.add(ref.signal);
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
      if (a.cloud && !tpl.cloud) tpl.cloud = true;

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
        return this._hass.callApi("POST", "ujin/inbox", { name: fileName, content });
      })
      .catch(e => console.warn("Не удалось пометить imported:", e));
  },
};