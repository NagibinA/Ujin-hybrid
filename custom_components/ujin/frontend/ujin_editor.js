/// ujin_editor.js
import { renderDeviceCard } from "./render.js";
import { renderTemplates, renderTemplateFields } from "./ui/templates.js";
import { renderModules } from "./ui/modules.js";
import { renderBase, renderVersions } from "./ui/containers.js";
import { TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES } from "./ui/constants.js";
import { esc, renderSelect } from "./ui/helpers.js";
import { SIGNAL_HINTS } from "./ui/signal_hints.js";

import { deviceActions } from "./ui/actions_devices.js";
import { templateActions } from "./ui/actions_templates.js";
import { moduleActions } from "./ui/actions_modules.js";
import { sectionActions } from "./ui/actions_sections.js";
import { featureActions } from "./ui/actions_features.js";
import { photoActions } from "./ui/actions_photos.js";
import { translationActions } from "./ui/actions_translations.js";

import { listViews } from "./ui/views_list.js";
import { deviceViews } from "./ui/views_device.js";
import { createViews } from "./ui/views_create.js";
import { chooseViews } from "./ui/views_choose.js";
import { importViews } from "./ui/views_import.js";
import { helpViews } from "./ui/views_help.js";
import { signalHintsViews } from "./ui/views_signal_hints.js";
import { backupViews } from "./ui/views_backup.js";

class UjinEditorPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._rendered = false;
    this._autoLoaded = false;
    this.manifest = null;
    this.translations = {};
    this.translationsEn = {};
    this.openSections = new Set();
    this.openItems = new Set();
    this.openVersions = new Set();
    this.openTemplates = new Set();
    this.showAllTemplateFields = new Set();
    this.openSignalHints = new Set();
    this.collapsedDevices = new Set();
    this.collapsedTemplateGroups = new Set();
    this.templatesCollapsed = false;
    this.modulesCollapsed = false;
    this.devicesCollapsed = false;
    this.signalHintsCollapsed = false;
    this.signalHintsSearch = "";
    this.signalHintsTypeFilter = "";
    this.signalHintsCategoryFilter = "";
    this.templateSearch = "";
    this.templateTypeFilter = "";
    this.templateOnlyUnused = false;
    this.templateOnlyBadDc = false;
    this.devicesSearch = "";
    this.deviceSectionFilter = "";
    this.currentDevice = null;
    this.currentView = null;
    this.currentTab = "devices";
    this._draft = null;
    this._choose = null;
    this._photoFilesCache = [];
    this._importList = [];
    this._importParsed = null;
    this._iconPollTimer = null;
    this._tplExport = null;
    this._tplImport = null;
    this._tplImportResult = null;
    this._lastTemplateImportSnapshot = null;
    this._devExport = null;
    this._devImport = null;
    this._devImportResult = null;
    this._lastDeviceImportSnapshot = null;
    this._shExport = null;
    this._shImport = null;
    this._shImportResult = null;
    this._lastSignalHintsSnapshot = null;
    this._inboxCacheList = null;
    this._inboxCacheFiles = null;
    this._dirty = false;
    this._beforeUnloadBound = false;

    this._renderTemplateFields = (tplKey, tpl) => renderTemplateFields(this, tplKey, tpl);
    this._onBeforeUnload = (e) => {
      if (!this._dirty) return;
      e.preventDefault();
      e.returnValue = "";
      return "";
    };
  }

  set hass(hass) {
    this._hass = hass;
    this._maybeRender();
    if (this._hass && !this._autoLoaded) {
      this._autoLoaded = true;
      this.loadManifest();
    }
  }

  set narrow(narrow) { this._narrow = narrow; }

  connectedCallback() {
    this._maybeRender();
    if (typeof window !== "undefined" && !this._beforeUnloadBound) {
      window.addEventListener("beforeunload", this._onBeforeUnload);
      this._beforeUnloadBound = true;
    }
    if (this._hass && !this._autoLoaded) {
      this._autoLoaded = true;
      this.loadManifest();
    }
  }

  disconnectedCallback() {
    if (this._iconPollTimer) {
      clearInterval(this._iconPollTimer);
      this._iconPollTimer = null;
    }
    if (typeof window !== "undefined" && this._beforeUnloadBound) {
      window.removeEventListener("beforeunload", this._onBeforeUnload);
      this._beforeUnloadBound = false;
    }
  }

  _maybeRender() {
    if (!this._hass || !this.shadowRoot || this._rendered) return;
    this._rendered = true;
    this._render();
  }

  _setStatus(symbol, cls) {
    const el = this.shadowRoot.getElementById("status");
    if (!el) return;
    el.className = "status-dot " + (cls || "");
    el.textContent = symbol;
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; margin: 0; font: 14px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f4f6f8; color: #1c2733; min-height: 100vh; }
        * { box-sizing: border-box; }
        header { background: #10233c; color: #fff; padding: 10px 16px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; position: sticky; top: 0; z-index: 10; }
        header .spacer { flex: 1; }
        .status-dot { width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; color: #fff; background: #1f7a3a; }
        .status-dot.ok { background: #1f7a3a; }
        .status-dot.err { background: #c0392b; }
        .status-dot.warn { background: #b7791f; }
        .status-dot.loading { background: #1a6fd4; }
        button { font: inherit; padding: 5px 10px; border: 1px solid #d7dde3; border-radius: 6px; background: #fff; cursor: pointer; color: #1c2733; display: inline-flex; align-items: center; gap: 6px; }
        button:hover { border-color: #1a6fd4; color: #1a6fd4; }
        button.primary { background: #1a6fd4; border-color: #1a6fd4; color: #fff; }
        button.primary:hover { background: #155cb0; color: #fff; }
        button.small { padding: 2px 6px; font-size: 12px; }
        button.danger { border-color: #c0392b; color: #c0392b; }
        button.danger:hover { background: #c0392b; color: #fff; }
        .tabs { display: flex; gap: 6px; margin: 12px auto 0; padding: 0 12px; max-width: 1100px; flex-wrap: wrap; }
        .tab { padding: 6px 12px; border-radius: 8px 8px 0 0; border: 1px solid #d7dde3; border-bottom: none; background: #eef2f6; color: #1c2733; cursor: pointer; user-select: none; }
        .tab:hover { background: #e4eaf1; }
        .tab.active { background: #fff; border-color: #1a6fd4; color: #1a6fd4; font-weight: bold; }
        #wrap { max-width: 1100px; margin: 0 auto 14px; padding: 0 12px; }
        .card { background: #fff; border: 1px solid #d7dde3; border-radius: 10px; margin-bottom: 14px; overflow: hidden; }
        .dev-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #eef2f6; border-bottom: 1px solid #d7dde3; cursor: pointer; user-select: none; }
        .dev-head:hover { background: #e4eaf1; }
        .dev-head .actions { margin-left: auto; display: flex; gap: 6px; align-items: center; }
        .dev-head .key { margin-left: 0; }
        .dev-head .actions .sep { width: 1px; height: 18px; background: #c9d6e3; margin: 0 4px; }
        .dev-body { padding: 10px 12px; }
        .scroll-block { max-height: 75vh; overflow-y: auto; padding-right: 4px; }
        .row { display: flex; gap: 10px; margin-bottom: 10px; align-items: center; }
        .row label { font-weight: bold; min-width: 120px; }
        .row input, .row select { flex: 1; padding: 6px; border: 1px solid #d7dde3; border-radius: 6px; font: inherit; }
        .row ha-icon-picker { flex: 1; min-width: 0; width: 100%; }
        .row ha-icon-picker::part(trigger), .row ha-icon-picker::part(value) { width: 100%; }
        .ok { color: #2e7d32; } .err { color: #c0392b; } .warn { color: #b7791f; }
        .key { color: #5c6b7a; font-size: 12px; background: #e2e8f0; padding: 2px 6px; border-radius: 4px; margin-left: auto; }
        .sec { border: 1px solid #d7dde3; border-radius: 8px; margin-bottom: 8px; }
        .sec-head { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: #f7f9fb; cursor: pointer; user-select: none; }
        .sec-head:hover { background: #eef2f6; }
        .sec-head .cnt { color: #5c6b7a; font-size: 12px; }
        .sec-head .actions { margin-left: auto; display: flex; gap: 4px; }
        .sec-body { padding: 8px 10px; border-top: 1px solid #d7dde3; display: none; }
        .sec-body.open { display: block; }
        .item { border-left: 2px solid #d7dde3; padding-left: 10px; margin-bottom: 4px; }
        .item-head { display: flex; align-items: center; gap: 8px; padding: 4px 8px; background: #fafbfc; cursor: pointer; border-radius: 4px; }
        .item-head:hover { background: #f0f4f8; }
        .item-head .sig { font-weight: bold; font-size: 13px; }
        .item-head .actions { margin-left: auto; display: flex; gap: 4px; }
        .item-body { padding: 8px; display: none; }
        .item-body.open { display: block; }
        .field { display: flex; gap: 8px; margin-bottom: 6px; align-items: center; }
        .field label { width: 100px; font-size: 12px; color: #5c6b7a; }
        .field input, .field select { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 13px; }
        .field textarea { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 12px; font-family: monospace; }
        .field:has(ha-icon-picker) { align-items: flex-start; }
        .field ha-icon-picker { flex: 1; min-width: 0; position: relative; z-index: 2; width: 100%; }
        .json-area { width: 100%; min-height: 110px; height: auto; font-family: monospace; font-size: 12px; line-height: 1.4; resize: vertical; }
        .hint { color: #5c6b7a; font-size: 12px; }
        .badge { font-size: 11px; padding: 1px 5px; border-radius: 3px; background: #e2e8f0; color: #5c6b7a; }
        .badge.unclear { background: #fde68a; color: #92400e; }
        .badge.usage { background: #dbeafe; color: #1e40af; }
        .badge.err { background: #fecaca; color: #991b1b; }
        .muted { color: #5c6b7a; font-size: 12px; }
        .templates-block, .modules-block, .devices-block { padding: 0; }
        .tpl-group { border: 1px dashed #d7dde3; border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; background: #fbfcfe; }
        .tpl-group-title { font-size: 12px; font-weight: bold; color: #1a6fd4; margin-bottom: 6px; }
        .meta-block { border: 1px dashed #c9d6e3; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; background: #fbfcfe; }
        .meta-title { font-size: 12px; font-weight: bold; color: #1a6fd4; margin-bottom: 6px; }
        .mod-row { display: flex; align-items: center; gap: 8px; padding: 4px 8px; background: #fafbfc; border-radius: 4px; margin-bottom: 4px; }
        .mod-id { font-weight: bold; font-family: monospace; min-width: 60px; }
        .mod-row select, .mod-row input { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font: inherit; font-size: 13px; }
        .kv-row { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
        .kv-row input { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 13px; }
        .kv-row input.kv-key { max-width: 160px; font-family: monospace; }
        .kv-row input.kv-val { flex: 2; }
        .device-page { background: #fff; border: 1px solid #d7dde3; border-radius: 12px; padding: 16px; }
        .device-page-top { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; margin-bottom: 16px; }
        .device-photo { width: 280px; height: 280px; border: 1px solid #d7dde3; border-radius: 12px; background: #f7f9fb; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .device-photo img { max-width: 100%; max-height: 100%; object-fit: contain; }
        .device-photo .ph-icon { width: 120px; height: 120px; color: #9fb0c2; }
        .device-info { flex: 1; min-width: 280px; }
        .device-info .row label { min-width: 110px; }
        .page-actions { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; align-items: center; }
        .page-title { font-size: 18px; font-weight: bold; margin-right: auto; }
        .modules-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
        .chip { font-size: 12px; background: #e2e8f0; padding: 2px 8px; border-radius: 999px; color: #1c2733; }
        .form-actions { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
        .form-error { color: #c0392b; font-size: 12px; margin: 4px 0 8px; }
        .list-scroll { max-height: 60vh; overflow-y: auto; border: 1px solid #d7dde3; border-radius: 8px; background: #fbfcfe; padding: 6px; }
        .pick-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; cursor: pointer; border-bottom: 1px solid #eef2f6; }
        .pick-row:hover { background: #eef2f6; }
        .pick-row .name { font-weight: bold; }
        .pick-row .sig { color: #5c6b7a; font-family: monospace; font-size: 12px; }
        .pick-row .type { margin-left: auto; }
        .search-input { width: 100%; padding: 6px; border: 1px solid #d7dde3; border-radius: 6px; margin-bottom: 8px; font: inherit; }
        .photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; max-height: 60vh; overflow-y: auto; padding: 4px; }
        .photo-card { border: 1px solid #d7dde3; border-radius: 8px; background: #fff; overflow: hidden; display: flex; flex-direction: column; }
        .photo-card img { width: 100%; height: 110px; object-fit: contain; background: #f7f9fb; cursor: pointer; }
        .photo-card .ph-name { font-size: 11px; color: #5c6b7a; padding: 4px 6px; word-break: break-all; }
        .photo-card .ph-actions { display: flex; gap: 4px; padding: 4px 6px; }
        .tpl-split { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
        .tpl-fields { flex: 1; min-width: 280px; }
        .tpl-json { width: 380px; max-width: 100%; }
        .help-body h2 { margin: 0 0 12px; font-size: 18px; }
        .help-body h3 { margin: 16px 0 6px; font-size: 14px; color: #1a6fd4; }
        .help-body p, .help-body li { font-size: 13px; line-height: 1.5; }
        .help-body code { background: #eef2f6; padding: 1px 4px; border-radius: 4px; font-size: 12px; }
        .devices-block .card { margin-bottom: 3px; border-radius: 6px; }
        .devices-block .dev-head { padding: 4px 10px; }
        .devices-block .dev-head .model-badge { font-size: 11px; }

        .ui-filter-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
        .ui-filter-input {
          flex: 1; min-width: 180px; margin: 0;
          height: 32px; padding: 0 8px;
          border: 1px solid #d7dde3; border-radius: 6px;
          font: inherit; font-size: 13px; box-sizing: border-box;
          background: #fff; color: #1c2733;
        }
        .ui-filter-input:focus { outline: none; border-color: #1a6fd4; }
        .ui-filter-select { min-width: 130px; }
        .ui-filter-select select {
          width: 100%; height: 32px; padding: 0 6px;
          border: 1px solid #d7dde3; border-radius: 6px;
          font: inherit; font-size: 13px; box-sizing: border-box;
          background: #fff; color: #1c2733;
        }
        .ui-filter-select select:focus { outline: none; border-color: #1a6fd4; }
        .ui-filter-btn {
          height: 32px; padding: 0 12px;
          border: 1px solid #d7dde3; border-radius: 6px;
          font: inherit; font-size: 13px; box-sizing: border-box;
          background: #fff; color: #1c2733; cursor: pointer;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .ui-filter-btn:hover { border-color: #1a6fd4; color: #1a6fd4; }
        .ui-filter-btn.primary { background: #1a6fd4; border-color: #1a6fd4; color: #fff; }
        .ui-filter-btn.primary:hover { background: #155cb0; color: #fff; }
        .ui-filter-btn.danger { border-color: #c0392b; color: #c0392b; }
        .ui-filter-btn.danger:hover { background: #c0392b; color: #fff; }

        .item-ctrl {
          height: 26px; padding: 0 8px;
          border: 1px solid #d7dde3; border-radius: 6px;
          font: inherit; font-size: 12px; box-sizing: border-box;
          background: #fff; color: #1c2733; cursor: pointer;
          display: inline-flex; align-items: center; gap: 4px;
        }
        .item-ctrl:hover { border-color: #1a6fd4; color: #1a6fd4; }
        .item-ctrl.primary { background: #1a6fd4; border-color: #1a6fd4; color: #fff; }
        .item-ctrl.primary:hover { background: #155cb0; color: #fff; }
        .item-ctrl.danger { border-color: #c0392b; color: #c0392b; }
        .item-ctrl.danger:hover { background: #c0392b; color: #fff; }
        select.item-ctrl { padding: 0 4px; }
      </style>
      <header>
        <span id="status" class="status-dot ok" title="Готов к работе">✓</span>
        <span class="spacer"></span>
        <button id="save" class="primary" title="Сохранить базу и перезагрузить интеграцию">💾 Сохранить</button>
      </header>
      <div class="tabs" id="tabs">
        <div class="tab" data-tab="devices">Устройства</div>
        <div class="tab" data-tab="templates">Шаблоны</div>
        <div class="tab" data-tab="modules">Модули</div>
        <div class="tab" data-tab="signals">База ключей</div>
        <div class="tab" data-tab="import">Данные для обработки</div>
        <div class="tab" data-tab="backups">Резервные копии</div>
        <div class="tab" data-tab="help">Справка</div>
      </div>
      <div id="wrap">
        <div id="content"></div>
      </div>
    `;
    this.shadowRoot.getElementById("save").addEventListener("click", () => this.saveAndReload());

    this.shadowRoot.querySelectorAll("#tabs .tab").forEach((el) => {
      el.addEventListener("click", () => this.setTab(el.getAttribute("data-tab")));
    });

    this._syncTabs();
    this.renderContent();
  }

  _syncTabs() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll("#tabs .tab").forEach((el) => {
      el.classList.toggle("active", el.getAttribute("data-tab") === (this.currentTab || "devices"));
    });
  }

  _readIconValue(el) {
    if (!el) return "";
    let val = typeof el.value === "string" ? el.value : "";
    if (val) return val;

    const sr = el.shadowRoot;
    if (!sr) return "";

    const headline = sr.querySelector('span[slot="headline"]');
    if (headline && headline.textContent) {
      const t = headline.textContent.trim();
      if (t) return t;
    }

    const field = sr.querySelector("ha-picker-field");
    if (field) {
      const trigger = field.querySelector("button#trigger");
      if (trigger && trigger.innerText) {
        const t = trigger.innerText.trim();
        if (t) return t;
      }
      const text = field.textContent || "";
      const m = text.match(/mdi:[a-z0-9-]+/i);
      if (m) return m[0];
    }

    const combo = sr.querySelector("ha-combo-box");
    if (combo && combo.value) return String(combo.value);

    return "";
  }

  _applyIconValue(kind, key, val) {
    if (val === undefined || val === null) return;
    let changed = false;

    if (kind === "template" && key) {
      const tpl = this.manifest?._templates?.[key];
      if (tpl && tpl.icon !== val) {
        this.updateTemplate(key, "icon", val);
        changed = true;
      }
    } else if (kind === "draft") {
      if (this._draft && this._draft[key || "icon"] !== val) {
        this._draftSet(key || "icon", val);
        changed = true;
      }
    } else if (kind === "item" && key) {
      const [devKey, ct, vid, sec, idxStr] = key.split("|");
      const idx = parseInt(idxStr, 10);
      if (devKey && sec && !isNaN(idx)) {
        const container = this._resolveContainer(devKey, ct, vid);
        const ref = container?.[sec]?.[idx];
        const cur = ref && typeof ref === "object" ? ref.icon : undefined;
        if (cur !== val) {
          this.updateItem(devKey, ct, vid, sec, idx, "icon", val);
          changed = true;
        }
      }
    } else if (kind === "device" && key) {
      const dev = this.manifest?.[key];
      if (dev && dev.icon !== val) {
        this.updateField(key, "icon", val);
        changed = true;
      }
    }

    if (changed) this.markDirty();
    this._syncIconUi(kind, key, val);
  }

  _syncIconUi(kind, key, val) {
    const root = this.shadowRoot;
    if (!root) return;

    const picker = root.querySelector(
      `ha-icon-picker[data-icon-kind="${kind}"]` + (key ? `[data-icon-key="${key}"]` : "")
    );
    if (picker) {
      picker._ujinLastVal = val;
      if (picker.value !== val) picker.value = val;
      picker.setAttribute("value", val);
    }

    if (kind === "template" && key) {
      const tpl = this.manifest && this.manifest._templates && this.manifest._templates[key];
      if (tpl) tpl.icon = val;

      root.querySelectorAll(`input[data-icon-manual-key="${key}"]`).forEach((inp) => {
        if (inp.value !== val) inp.value = val;
      });

      const ta = root.querySelector(`textarea[data-json-key="${key}"]`);
      if (ta && tpl) ta.value = JSON.stringify(tpl, null, 2);
    } else if (kind === "draft") {
      root.querySelectorAll(`input[placeholder="mdi:..."]`).forEach((inp) => {
        if (inp.value !== val) inp.value = val;
      });
    }
  }

  _bindIconPickers() {
    const root = this.shadowRoot;
    if (!root) return;

    const applyFromEl = (el, detailValue) => {
      const explicit = detailValue !== undefined && detailValue !== null;
      const val = explicit ? String(detailValue) : this._readIconValue(el);
      if (!explicit && !val) return;

      const kind = el.getAttribute("data-icon-kind");
      const key = el.getAttribute("data-icon-key") || "";
      if (!kind) return;

      const lastVal = el._ujinLastVal !== undefined ? el._ujinLastVal : null;
      if (lastVal === val) return;
      el._ujinLastVal = val;
      this._applyIconValue(kind, key, val);
    };

    root.querySelectorAll("ha-icon-picker").forEach((el) => {
      if (!el._ujinBound) {
        el._ujinBound = true;
        el.addEventListener("value-changed", (e) => applyFromEl(el, e.detail?.value));
        el.addEventListener("change", () => applyFromEl(el));
        el.addEventListener("selected", () => applyFromEl(el));
        el.addEventListener("focusout", () => applyFromEl(el));
      }

      const sr = el.shadowRoot;
      if (sr) {
        sr.querySelectorAll("ha-picker-field, ha-combo-box, vaadin-combo-box-light").forEach((inner) => {
          if (inner._ujinBound) return;
          inner._ujinBound = true;
          inner.addEventListener("value-changed", (e) => applyFromEl(el, e.detail?.value));
          inner.addEventListener("change", () => applyFromEl(el));
        });
      }
    });

    if (this._iconPollTimer) {
      clearInterval(this._iconPollTimer);
      this._iconPollTimer = null;
    }
    const pickers = Array.from(root.querySelectorAll("ha-icon-picker"));
    if (pickers.length > 0) {
      this._iconPollTimer = setInterval(() => {
        pickers.forEach((el) => {
          if (!el.isConnected) return;
          applyFromEl(el);
        });
      }, 500);
    }
  }

  _collectIconPickers() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll("ha-icon-picker").forEach((el) => {
      const val = this._readIconValue(el);
      if (!val) return;
      const kind = el.getAttribute("data-icon-kind");
      const key = el.getAttribute("data-icon-key") || "";
      if (kind === "template" && key) {
        const tpl = this.manifest?._templates?.[key];
        if (tpl && tpl.icon !== val) this.updateTemplate(key, "icon", val);
      } else if (kind === "draft") {
        if (this._draft && this._draft[key || "icon"] !== val) this._draftSet(key || "icon", val);
      } else if (kind === "item" && key) {
        const [devKey, ct, vid, sec, idxStr] = key.split("|");
        const idx = parseInt(idxStr, 10);
        if (devKey && sec && !isNaN(idx)) {
          const container = this._resolveContainer(devKey, ct, vid);
          const ref = container?.[sec]?.[idx];
          const cur = ref && typeof ref === "object" ? ref.icon : undefined;
          if (cur !== val) this.updateItem(devKey, ct, vid, sec, idx, "icon", val);
        }
      } else if (kind === "device" && key) {
        const dev = this.manifest?.[key];
        if (dev && dev.icon !== val) this.updateField(key, "icon", val);
      }
    });
  }

  applyTemplateJson(tplKey, text) {
    if (!this.manifest || !this.manifest._templates) return;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object") throw new Error("JSON должен быть объектом");
      const current = this.manifest._templates[tplKey];
      if (JSON.stringify(current) === JSON.stringify(parsed)) return;
      this.manifest._templates[tplKey] = parsed;
      this.markDirty();
      this.renderTemplates();
    } catch (e) {
      alert("Ошибка в JSON: " + (e.message || e));
    }
  }

  renderContent() {
    const div = this.shadowRoot.getElementById("content");
    if (!div) return;

    if (this.currentTab === "help") {
      this.currentView = "help";
    } else if (this.currentView === "help") {
      this.currentView = null;
    }
    if (this.currentTab !== "backups" && this.currentView === "backups") {
      this.currentView = null;
    }

    this._syncTabs();

    if (this.currentView === "help") {
      div.innerHTML = this.renderHelpPage();
      this._bindHelpPage();
      return;
    }
    if (this.currentTab === "signals" && !this.currentView) {
      div.innerHTML = this.renderSignalHintsPage();
      return;
    }
    if (this.currentTab === "import" && !this.currentView) {
      this.openImportInbox();
      return;
    }
    if (this.currentTab === "backups" && !this.currentView) {
      this.openBackups();
      return;
    }
    if (this.currentView === "template-export") {
      div.innerHTML = this.renderTemplateExportPage();
      this._bindTemplateExportPage();
      return;
    }
    if (this.currentView === "template-import") {
      div.innerHTML = this.renderTemplateImportPage();
      this._bindTemplateImportPage();
      return;
    }
    if (this.currentView === "template-import-preview") {
      div.innerHTML = this.renderTemplateImportPreviewPage();
      return;
    }
    if (this.currentView === "template-import-result") {
      div.innerHTML = this.renderTemplateImportResultPage();
      return;
    }
    if (this.currentView === "device-export") {
      div.innerHTML = this.renderDeviceExportPage();
      return;
    }
    if (this.currentView === "device-import") {
      div.innerHTML = this.renderDeviceImportPage();
      this._bindDeviceImportPage();
      return;
    }
    if (this.currentView === "device-import-preview") {
      div.innerHTML = this.renderDeviceImportPreviewPage();
      return;
    }
    if (this.currentView === "device-import-result") {
      div.innerHTML = this.renderDeviceImportResultPage();
      return;
    }
    if (this.currentView === "signal-hints-export") {
      div.innerHTML = this.renderSignalHintsExportPage();
      return;
    }
    if (this.currentView === "signal-hints-import") {
      div.innerHTML = this.renderSignalHintsImportPage();
      return;
    }
    if (this.currentView === "signal-hints-import-preview") {
      div.innerHTML = this.renderSignalHintsImportPreviewPage();
      return;
    }
    if (this.currentView === "signal-hints-import-result") {
      div.innerHTML = this.renderSignalHintsImportResultPage();
      return;
    }
    if (this.currentView === "add-entity") {
      div.innerHTML = this.renderAddEntityMenuPage();
      return;
    }
    if (this.currentView === "new-template") {
      div.innerHTML = this.renderNewTemplatePage();
      this._bindIconPickers();
      return;
    }
    if (this.currentView === "new-device") {
      div.innerHTML = this.renderNewDevicePage();
      this._bindIconPickers();
      return;
    }
    if (this.currentView === "new-module") {
      div.innerHTML = this.renderNewModulePage();
      this._bindIconPickers();
      return;
    }
    if (this.currentView === "choose-template") {
      div.innerHTML = this.renderChooseTemplatePage();
      this._bindIconPickers();
      return;
    }
    if (this.currentView === "choose-photo") {
      div.innerHTML = this.renderChoosePhotoPage();
      this._bindChoosePhotoPage();
      return;
    }
    if (this.currentView === "import-inbox") {
      div.innerHTML = this.renderImportInboxPage();
      this._bindImportInboxPage();
      return;
    }
    if (this.currentView === "import-preview") {
      div.innerHTML = this.renderImportPreviewPage();
      return;
    }
    if (this.currentView === "backups") {
      div.innerHTML = this.renderBackupsPage();
      this._bindBackupsPage();
      return;
    }

    if (this.currentDevice && this.manifest && this.manifest[this.currentDevice]) {
      div.innerHTML = this.renderDevicePage(this.currentDevice);
      this._bindDevicePage(this.currentDevice);
      this._bindIconPickers();
      return;
    }

    this.renderListPage();
    this._bindIconPickers();
  }

  async loadManifest() {
    this._setStatus("…", "loading");
    try {
      const data = await this._hass.callApi("GET", "ujin/manifest");
      this.manifest = data;
      if (!this.manifest._templates) this.manifest._templates = {};
      if (!this.manifest._modules) this.manifest._modules = {};

      if (Object.keys(this.translations).length === 0) {
        try {
          this.translations = await this._hass.callApi("GET", "ujin/translations");
        } catch (e) {
          console.warn("Не удалось загрузить переводы (ru):", e);
        }
      }
      if (Object.keys(this.translationsEn).length === 0) {
        try {
          this.translationsEn = await this._hass.callApi("GET", "ujin/translations?lang=en");
        } catch (e) {
          console.warn("Не удалось загрузить переводы (en):", e);
        }
      }

      await this.loadSignalHints();

      const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
      this.collapsedDevices = new Set(devKeys);
      this.devicesCollapsed = false;
      this.templatesCollapsed = false;
      this.modulesCollapsed = false;
      this.signalHintsCollapsed = false;

      this._inboxCacheList = null;
      this._inboxCacheFiles = null;

      this._dirty = false;
      this._setStatus("✓", "ok");
      this.renderAll();
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка загрузки:", err);
    }
  }

  async saveManifest() {
    if (!this.manifest) { this._setStatus("✕", "err"); return; }
    this._collectIconPickers();
    this._setStatus("…", "loading");
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
      this._lastTemplateImportSnapshot = null;
      this._dirty = false;
      this._setStatus("✓", "ok");
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения:", err);
    }
  }

  async saveManifestOnly() {
    if (!this.manifest) { this._setStatus("✕", "err"); return false; }
    this._setStatus("…", "loading");
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      this._dirty = false;
      this._setStatus("✓", "ok");
      return true;
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения манифеста:", err);
      return false;
    }
  }

  async saveAndReload() {
    if (!this.manifest) { this._setStatus("✕", "err"); return; }
    this._collectIconPickers();
    this._setStatus("…", "loading");
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
      this._lastTemplateImportSnapshot = null;
      this._dirty = false;
      this._setStatus("✓", "ok");
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения:", err);
      return;
    }
    try {
      if (this._hass && typeof this._hass.callService === "function") {
        await this._hass.callService("homeassistant", "reload_all");
      } else {
        location.reload();
      }
    } catch (e) {
      console.warn("Не удалось перезагрузить интеграцию:", e);
      if (typeof location !== "undefined") location.reload();
    }
  }

  renderAll() {
    if (this.currentView || this.currentDevice) this.renderContent();
    else this.renderListPage();
  }

  addTemplate() { this.openNewTemplate(); }
  addDevice() { this.openNewDevice(); }
  addModule() { this.openNewModule(); }

  markDirty() { this._dirty = true; this._setStatus("!", "warn"); }
}

Object.assign(
  UjinEditorPanel.prototype,
  deviceActions,
  templateActions,
  moduleActions,
  sectionActions,
  featureActions,
  photoActions,
  translationActions,
  listViews,
  deviceViews,
  createViews,
  chooseViews,
  importViews,
  backupViews,
  helpViews,
  signalHintsViews
);

["renderTemplates", "renderModules", "renderListPage", "renderAll"].forEach((name) => {
  const orig = UjinEditorPanel.prototype[name];
  if (typeof orig !== "function") return;
  UjinEditorPanel.prototype[name] = function (...args) {
    const result = orig.apply(this, args);
    if (typeof this._bindIconPickers === "function") this._bindIconPickers();
    return result;
  };
});

customElements.define("ujin-editor-panel", UjinEditorPanel);