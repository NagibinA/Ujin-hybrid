// ui/views_signal_hints.js
import { esc, renderSelect } from "./helpers.js";
import { TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES } from "./constants.js";
import { SIGNAL_HINTS } from "./signal_hints.js";
import {
  IO_FORMAT_VERSION, IO_IMPORT_MAX_BYTES, IO_KEY_RE, ioDateStamp,
  ioRenderConflictBlock, ioResolveName,
} from "./io_common.js";

const SH_FORMAT_VERSION = IO_FORMAT_VERSION;
const SH_IMPORT_MAX_BYTES = IO_IMPORT_MAX_BYTES;
const SH_KEY_RE = IO_KEY_RE;

export const signalHintsViews = {
  openSignalHints() {
    this.currentTab = "signals";
    this.currentView = null;
    this.currentDevice = null;
    this.renderContent();
  },

  _signalHintKey(signal) { return `signal:${signal}`; },

  toggleSignalHint(signal) {
    const key = this._signalHintKey(signal);
    const willOpen = !this.openSignalHints.has(key);
    if (willOpen) this.openSignalHints.add(key);
    else this.openSignalHints.delete(key);
    const root = this.shadowRoot;
    if (!root) return;
    const item = root.querySelector(`.item[data-hint-key="${CSS.escape(signal)}"]`);
    if (!item) { this.renderContent(); return; }
    const head = item.querySelector(".item-head .tri");
    const body = item.querySelector(".item-body");
    if (head) head.textContent = willOpen ? "▼" : "▶";
    if (body) body.style.display = willOpen ? "block" : "none";
  },

  toggleSignalHintsCollapsed() {
    this.signalHintsCollapsed = !this.signalHintsCollapsed;
    this.renderContent();
  },

  _signalHintsSearchInput(value) { this.signalHintsSearch = value || ""; this._refreshSignalHintsList(); },
  _signalHintsTypeFilter(value) { this.signalHintsTypeFilter = value || ""; this._refreshSignalHintsList(); },
  _signalHintsCategoryFilter(value) { this.signalHintsCategoryFilter = value || ""; this._refreshSignalHintsList(); },
  _signalHintsResetFilters() {
    this.signalHintsSearch = ""; this.signalHintsTypeFilter = ""; this.signalHintsCategoryFilter = "";
    this._refreshSignalHintsList();
  },

  _signalHintsFilteredEntries() {
    const q = (this.signalHintsSearch || "").toLowerCase();
    const tf = this.signalHintsTypeFilter || "";
    const cf = this.signalHintsCategoryFilter || "";
    return Object.entries(SIGNAL_HINTS).filter(([signal, h]) => {
      if (tf && (h.type || "") !== tf) return false;
      if (cf && (h.category || "") !== cf) return false;
      if (!q) return true;
      const hay = `${signal} ${h.name || ""} ${h.description || ""} ${h.type || ""} ${h.category || ""}`.toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => a[0].localeCompare(b[0]));
  },

  _refreshSignalHintsList() {
    const listEl = this.shadowRoot.getElementById("signal-hints-list");
    if (listEl) {
      const oldScroll = listEl.scrollTop || 0;
      listEl.innerHTML = this._renderSignalHintItems();
      listEl.scrollTop = oldScroll;
    }
    const cnt = this.shadowRoot.getElementById("signal-hints-count");
    if (cnt) cnt.textContent = this._signalHintsCounterText();
  },

  _signalHintsCounterText() {
    const total = Object.keys(SIGNAL_HINTS || {}).length;
    const shown = this._signalHintsFilteredEntries().length;
    return shown === total ? `всего: ${total}` : `показано ${shown} из ${total}`;
  },

  _renderSignalHintItems() {
    const entries = this._signalHintsFilteredEntries();
    if (entries.length === 0) return `<div class="hint" style="padding:8px;">Нет подходящих ключей.</div>`;
    let html = "";
    for (const [signal, h] of entries) {
      const key = this._signalHintKey(signal);
      const isOpen = this.openSignalHints.has(key);
      const typeBadge = h.type ? `<span class="badge">${esc(h.type)}</span>` : "";
      const catBadge = h.category ? `<span class="badge usage">${esc(h.category)}</span>` : "";
      const cloudBadge = h.cloud ? `<span class="badge usage" title="доступно из облака">cloud</span>` : "";
      const name = h.name || signal;
      const body = `
        <div class="item-body" style="display:${isOpen ? "block" : "none"};">
          <div class="field"><label title="type">Тип</label>
            ${renderSelect(TYPES, h.type || "sensor", `this.getRootNode().host.updateSignalHint('${esc(signal)}','type',this.value)`)}
          </div>
          <div class="field"><label title="name">Название</label>
            <input type="text" value="${esc(h.name || "")}" onchange="this.getRootNode().host.updateSignalHint('${esc(signal)}','name',this.value)">
          </div>
          <div class="field"><label title="description">Описание</label>
            <input type="text" value="${esc(h.description || "")}" onchange="this.getRootNode().host.updateSignalHint('${esc(signal)}','description',this.value)">
          </div>
          <div class="field"><label title="device_class">Класс устройства</label>
            ${renderSelect(DEVICE_CLASSES, h.device_class || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','device_class',this.value)`)}
          </div>
          <div class="field"><label title="unit">Единица</label>
            ${renderSelect(UNITS, h.unit || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','unit',this.value)`)}
          </div>
          <div class="field"><label title="state_class">Класс состояния</label>
            ${renderSelect(STATE_CLASSES, h.state_class || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','state_class',this.value)`)}
          </div>
          <div class="field"><label title="category">Категория</label>
            ${renderSelect(CATEGORIES, h.category || "main", `this.getRootNode().host.updateSignalHint('${esc(signal)}','category',this.value)`)}
          </div>
          <div class="field"><label title="cloud">Доступно из облака</label>
            <input type="checkbox" ${h.cloud ? "checked" : ""} onchange="this.getRootNode().host.updateSignalHint('${esc(signal)}','cloud',this.checked)">
          </div>
          <div class="form-actions">
            <button class="small danger" onclick="this.getRootNode().host.deleteSignalHint('${esc(signal)}')">удалить из базы</button>
          </div>
        </div>
      `;
      html += `
        <div class="item" data-hint-key="${esc(signal)}">
          <div class="item-head" onclick="this.getRootNode().host.toggleSignalHint('${esc(signal)}')">
            <span class="tri">${isOpen ? "▼" : "▶"}</span>
            <span class="sig">${esc(signal)}</span>
            <span class="key">${esc(name)}</span>
            ${typeBadge}
            ${catBadge}
            ${cloudBadge}
          </div>
          ${body}
        </div>
      `;
    }
    return html;
  },

  renderSignalHintsPage() {
    const keys = Object.keys(SIGNAL_HINTS || {});
    const collapsed = !!this.signalHintsCollapsed;
    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleSignalHintsCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>База ключей</b>
        <span class="key" id="signal-hints-count">${esc(this._signalHintsCounterText())}</span>
        <button class="ui-filter-btn primary" onclick="event.stopPropagation(); this.getRootNode().host.addSignalHint()">добавить ключ</button>
        <button class="ui-filter-btn" onclick="event.stopPropagation(); this.getRootNode().host.openSignalHintsExport()">выгрузить</button>
        <button class="ui-filter-btn" onclick="event.stopPropagation(); this.getRootNode().host.openSignalHintsImport()">загрузить из файла</button>
        <button class="ui-filter-btn" onclick="event.stopPropagation(); this.getRootNode().host.saveSignalHints()">сохранить базу</button>
      </div>
    `;
    if (collapsed) return `<div class="card">${head}</div>`;
    const typeSel = renderSelect(["", ...TYPES], this.signalHintsTypeFilter || "", `this.getRootNode().host._signalHintsTypeFilter(this.value)`);
    const catSel = renderSelect(["", ...CATEGORIES], this.signalHintsCategoryFilter || "", `this.getRootNode().host._signalHintsCategoryFilter(this.value)`);
    return `
      <div class="card">
        ${head}
        <div class="dev-body">
          <div class="ui-filter-row">
            <input class="ui-filter-input" type="text" placeholder="Поиск по ключу / названию / описанию..."
              value="${esc(this.signalHintsSearch || "")}"
              oninput="this.getRootNode().host._signalHintsSearchInput(this.value)">
            <div class="ui-filter-select">${typeSel}</div>
            <div class="ui-filter-select">${catSel}</div>
            <button class="ui-filter-btn" onclick="this.getRootNode().host._signalHintsResetFilters()">сбросить</button>
          </div>
          <div id="signal-hints-list" class="scroll-block" style="border:none; background:transparent; padding:0;">
            ${this._renderSignalHintItems()}
          </div>
        </div>
      </div>
    `;
  },

  updateSignalHint(signal, field, value) {
    if (!signal || !SIGNAL_HINTS[signal]) return;
    const entry = SIGNAL_HINTS[signal];
    if (field === "cloud") {
      if (value) entry.cloud = true;
      else delete entry.cloud;
    } else if (value === "" && (field === "device_class" || field === "unit" || field === "state_class" || field === "description")) {
      delete entry[field];
    } else {
      entry[field] = value;
    }
    this.markDirty();
  },

  addSignalHint() {
    const raw = prompt("Ключ (signal), например, term или my_signal:", "");
    if (raw === null) return;
    const signal = String(raw || "").trim();
    if (!signal) return;
    if (SIGNAL_HINTS[signal]) {
      alert(`Ключ "${signal}" уже есть в базе.`);
      this.openSignalHints.add(this._signalHintKey(signal));
      this.renderContent();
      return;
    }
    SIGNAL_HINTS[signal] = { type: "sensor", device_class: "", unit: "", state_class: "", category: "main", name: signal, description: "" };
    this.openSignalHints.add(this._signalHintKey(signal));
    this.markDirty();
    this.renderContent();
  },

  deleteSignalHint(signal) {
    if (!signal) return;
    if (!confirm(`Удалить ключ "${signal}" из базы?`)) return;
    delete SIGNAL_HINTS[signal];
    this.openSignalHints.delete(this._signalHintKey(signal));
    this.markDirty();
    this.saveSignalHints();
    this.renderContent();
  },

  async saveSignalHints() {
    try {
      await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
      this._setStatus("✓", "ok");
    } catch (e) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения базы сигналов:", e);
    }
  },

  async loadSignalHints() {
    try {
      const data = await this._hass.callApi("GET", "ujin/signal_hints");
      if (data && typeof data === "object") {
        for (const [k, v] of Object.entries(data)) SIGNAL_HINTS[k] = v;
      }
    } catch (e) { console.warn("Не удалось загрузить базу сигналов:", e); }
  },

  // ===== Экспорт =====

  _shExportDateStamp() { return ioDateStamp(); },

  openSignalHintsExport() {
    this.currentTab = "signals";
    this._shExport = { mode: "all", selected: new Set(), search: "", typeFilter: "", categoryFilter: "" };
    this.currentView = "signal-hints-export";
    this.renderContent();
  },

  _shExportFilteredKeys() {
    const ex = this._shExport || {};
    const q = (ex.search || "").toLowerCase();
    const tf = ex.typeFilter || "";
    const cf = ex.categoryFilter || "";
    return Object.keys(SIGNAL_HINTS || {}).filter((key) => {
      const h = SIGNAL_HINTS[key] || {};
      if (tf && (h.type || "") !== tf) return false;
      if (cf && (h.category || "") !== cf) return false;
      if (!q) return true;
      const hay = `${key} ${h.name || ""} ${h.description || ""} ${h.type || ""} ${h.category || ""}`.toLowerCase();
      return hay.includes(q);
    }).sort();
  },

  _shExportRerenderKeepScroll() {
    const el = this.shadowRoot && this.shadowRoot.getElementById("sh-export-list");
    if (el) { const st = el.scrollTop || 0; el.innerHTML = this._renderShExportRows(); el.scrollTop = st; }
    const cnt = this.shadowRoot && this.shadowRoot.getElementById("sh-export-count");
    if (cnt && this._shExport) cnt.textContent = String(this._shExport.selected.size);
    const btn = this.shadowRoot && this.shadowRoot.getElementById("sh-export-btn");
    if (btn && this._shExport) btn.disabled = this._shExport.mode === "selected" && this._shExport.selected.size === 0;
  },

  _shExportSearchInput(value) { if (!this._shExport) return; this._shExport.search = value || ""; this._shExportRerenderKeepScroll(); },
  _shExportTypeFilter(value) { if (!this._shExport) return; this._shExport.typeFilter = value || ""; this._shExportRerenderKeepScroll(); },
  _shExportCategoryFilter(value) { if (!this._shExport) return; this._shExport.categoryFilter = value || ""; this._shExportRerenderKeepScroll(); },
  _shExportSetMode(mode) { if (!this._shExport) return; this._shExport.mode = mode === "selected" ? "selected" : "all"; this.renderContent(); },
  _shExportToggle(key) {
    if (!this._shExport) return;
    if (this._shExport.selected.has(key)) this._shExport.selected.delete(key);
    else this._shExport.selected.add(key);
    this._shExportRerenderKeepScroll();
  },
  _shExportSelectAll() { if (!this._shExport) return; this._shExport.selected = new Set(this._shExportFilteredKeys()); this._shExportRerenderKeepScroll(); },
  _shExportClear() { if (!this._shExport) return; this._shExport.selected = new Set(); this._shExportRerenderKeepScroll(); },

  _renderShExportRows() {
    const ex = this._shExport || { mode: "all", selected: new Set() };
    const keys = this._shExportFilteredKeys();
    if (keys.length === 0) return `<div class="hint" style="padding:8px;">Нет подходящих ключей.</div>`;
    return keys.map((key) => {
      const h = SIGNAL_HINTS[key] || {};
      const checked = ex.selected.has(key);
      const typeBadge = h.type ? `<span class="badge">${esc(h.type)}</span>` : "";
      const catBadge = h.category ? `<span class="badge usage">${esc(h.category)}</span>` : "";
      const cloudBadge = h.cloud ? `<span class="badge usage">cloud</span>` : "";
      return `
        <div class="pick-row" style="cursor:pointer;" onclick="this.getRootNode().host._shExportToggle('${esc(key)}')">
          <input type="checkbox" ${checked ? "checked" : ""} onclick="event.stopPropagation(); this.getRootNode().host._shExportToggle('${esc(key)}')">
          <span class="name">${esc(key)}</span>
          <span class="sig">${esc(h.name || "—")}</span>
          <span class="type">${typeBadge}${catBadge}${cloudBadge}</span>
        </div>
      `;
    }).join("");
  },

  renderSignalHintsExportPage() {
    const ex = this._shExport || { mode: "all", selected: new Set(), search: "", typeFilter: "", categoryFilter: "" };
    const total = Object.keys(SIGNAL_HINTS || {}).length;
    const selectedCount = ex.selected.size;
    const canExport = ex.mode === "all" || selectedCount > 0;
    const typeSel = renderSelect(["", ...TYPES], ex.typeFilter || "", `this.getRootNode().host._shExportTypeFilter(this.value)`);
    const catSel = renderSelect(["", ...CATEGORIES], ex.categoryFilter || "", `this.getRootNode().host._shExportCategoryFilter(this.value)`);
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Выгрузка базы ключей</span>
          <button id="sh-export-btn" class="ui-filter-btn primary" ${canExport ? "" : "disabled"}
            onclick="this.getRootNode().host.exportSignalHints(${ex.mode === "all" ? "null" : "Array.from(this.getRootNode().host._shExport.selected)"})">
            Выгрузить
          </button>
        </div>
        <div class="meta-block">
          <div class="meta-title">Что выгрузить</div>
          <div class="row">
            <label>Режим</label>
            <select onchange="this.getRootNode().host._shExportSetMode(this.value)">
              <option value="all" ${ex.mode === "all" ? "selected" : ""}>Все ключи (${total})</option>
              <option value="selected" ${ex.mode === "selected" ? "selected" : ""}>Только выбранные</option>
            </select>
          </div>
          <div class="hint">
            Выгрузка не изменяет базу. Имя файла: <code>ujin-signal-hints-${esc(this._shExportDateStamp())}.json</code>
            ${ex.mode === "selected" ? ` (выбрано: <span id="sh-export-count">${selectedCount}</span>)` : ""}
          </div>
        </div>
        ${ex.mode === "selected" ? `
          <div class="meta-block">
            <div class="meta-title">Выбор ключей</div>
            <div class="ui-filter-row">
              <button class="ui-filter-btn" onclick="this.getRootNode().host._shExportSelectAll()">выбрать все</button>
              <button class="ui-filter-btn" onclick="this.getRootNode().host._shExportClear()">снять выделение</button>
              <input class="ui-filter-input" type="text" placeholder="Поиск по ключу / названию / описанию..."
                value="${esc(ex.search || "")}" oninput="this.getRootNode().host._shExportSearchInput(this.value)">
              <div class="ui-filter-select">${typeSel}</div>
              <div class="ui-filter-select">${catSel}</div>
            </div>
            <div class="list-scroll" id="sh-export-list">${this._renderShExportRows()}</div>
          </div>
        ` : ""}
      </div>
    `;
  },

  exportSignalHints(selectedKeys) {
    const allKeys = Object.keys(SIGNAL_HINTS || {});
    const keys = Array.isArray(selectedKeys) ? selectedKeys : allKeys;
    const part = Array.isArray(selectedKeys);
    if (part && keys.length === 0) { alert("Не выбрано ни одного ключа."); return; }
    const hints = {};
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(SIGNAL_HINTS, k)) hints[k] = SIGNAL_HINTS[k];
    }
    const payload = { ujin_signal_hints: SH_FORMAT_VERSION, exported_at: new Date().toISOString(), hints };
    const fileName = part
      ? `ujin-signal-hints-${this._shExportDateStamp()}-part.json`
      : `ujin-signal-hints-${this._shExportDateStamp()}.json`;
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._shExport = null; this.currentView = null;
      this._setStatus("✓", "ok"); this.renderContent();
    } catch (e) { alert("Не удалось выгрузить базу ключей: " + (e.message || e)); }
  },

  // ===== Импорт =====

  openSignalHintsImport() {
    this.currentTab = "signals";
    this._shImport = {
      fileName: "", raw: null, records: [], strategy: "skip", error: "", warnings: [],
      total: 0, newCount: 0, conflictCount: 0, invalidCount: 0, summaryReady: false,
      _reservedNames: new Set(),
    };
    this.currentView = "signal-hints-import";
    this.renderContent();
  },

  renderSignalHintsImportPage() {
    const imp = this._shImport || {};
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Загрузка базы ключей из файла</span>
        </div>
        <div class="meta-block">
          <div class="meta-title">Файл базы ключей</div>
          <div class="hint" style="margin-bottom:8px;">
            Выберите JSON-файл выгрузки базы ключей (формат <code>ujin_signal_hints</code>, до 5 МБ).
          </div>
          <button class="ui-filter-btn primary" onclick="this.getRootNode().host._shImportPickFile()">Выбрать файл…</button>
          ${imp.fileName ? `<div class="hint" style="margin-top:6px;">Выбран: <b>${esc(imp.fileName)}</b></div>` : ""}
          ${imp.error ? `<div class="form-error">${esc(imp.error)}</div>` : ""}
        </div>
      </div>
    `;
  },

  _shImportPickFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > SH_IMPORT_MAX_BYTES) {
        this._shImport.error = `Файл слишком большой (${file.size} байт, максимум ${SH_IMPORT_MAX_BYTES}).`;
        this.renderContent(); return;
      }
      const reader = new FileReader();
      reader.onload = () => this._shImportParse(String(reader.result || ""), file.name);
      reader.onerror = () => { this._shImport.error = "Не удалось прочитать файл."; this.renderContent(); };
      reader.readAsText(file);
    };
    input.click();
  },

  _shImportParse(text, fileName) {
    const imp = this._shImport;
    if (!imp) return;
    imp.fileName = fileName || "";
    imp.error = ""; imp.warnings = [];

    let data;
    try { data = JSON.parse(text); }
    catch (e) { imp.error = "Ошибка разбора JSON: " + (e.message || e); imp.summaryReady = false; this.renderContent(); return; }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      imp.error = "Не похоже на файл базы ключей UJIN: ожидается JSON-объект.";
      imp.summaryReady = false; this.renderContent(); return;
    }
    if (!Object.prototype.hasOwnProperty.call(data, "hints")) {
      imp.error = "Не похоже на файл базы ключей UJIN: нет поля hints.";
      imp.summaryReady = false; this.renderContent(); return;
    }
    const ver = data.ujin_signal_hints;
    if (ver === undefined || ver === null) {
      imp.warnings.push("Устаревший формат: нет поля ujin_signal_hints — интерпретируем как версию 1.");
    } else if (typeof ver !== "number" || !isFinite(ver)) {
      imp.error = "Некорректное поле ujin_signal_hints (ожидается число).";
      imp.summaryReady = false; this.renderContent(); return;
    } else if (ver > SH_FORMAT_VERSION) {
      imp.error = `Формат создан более новой версией редактора (ujin_signal_hints=${ver}, поддерживается до ${SH_FORMAT_VERSION}).`;
      imp.summaryReady = false; this.renderContent(); return;
    }
    const hints = data.hints;
    if (!hints || typeof hints !== "object" || Array.isArray(hints)) {
      imp.error = "Поле hints должно быть объектом «ключ → запись».";
      imp.summaryReady = false; this.renderContent(); return;
    }

    const existing = SIGNAL_HINTS || {};
    const reserved = new Set(Object.keys(existing));
    for (const k of Object.keys(hints)) reserved.add(k);
    imp._reservedNames = reserved;

    const records = [];
    let newCount = 0, conflictCount = 0, invalidCount = 0;
    for (const key of Object.keys(hints)) {
      const rec = hints[key];
      const val = this._shValidateRecord(key, rec);
      if (!val.valid) {
        invalidCount += 1;
        records.push({ key, record: rec, status: "invalid", reason: val.reason, action: "skip" });
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(existing, key)) {
        conflictCount += 1;
        records.push({ key, record: rec, existing: existing[key], status: "conflict", reason: "", action: imp.strategy || "skip" });
      } else {
        newCount += 1;
        records.push({ key, record: rec, status: "new", reason: "", action: "add" });
      }
    }

    imp.raw = data; imp.records = records;
    imp.total = records.length; imp.newCount = newCount;
    imp.conflictCount = conflictCount; imp.invalidCount = invalidCount;
    imp.summaryReady = true;
    this.currentView = "signal-hints-import-preview";
    this.renderContent();
  },

  _shValidateRecord(key, rec) {
    if (typeof key !== "string" || !key) return { valid: false, reason: "пустой ключ" };
    if (!SH_KEY_RE.test(key)) return { valid: false, reason: "ключ содержит пробелы или начинается с точки" };
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) return { valid: false, reason: "запись не объект" };
    if (rec.type !== undefined && typeof rec.type !== "string") return { valid: false, reason: "type должен быть строкой" };
    if (rec.name !== undefined && typeof rec.name !== "string") return { valid: false, reason: "name должен быть строкой" };
    if (rec.description !== undefined && typeof rec.description !== "string") return { valid: false, reason: "description должен быть строкой" };
    if (rec.device_class !== undefined && typeof rec.device_class !== "string") return { valid: false, reason: "device_class должен быть строкой" };
    if (rec.unit !== undefined && typeof rec.unit !== "string") return { valid: false, reason: "unit должен быть строкой" };
    if (rec.state_class !== undefined && typeof rec.state_class !== "string") return { valid: false, reason: "state_class должен быть строкой" };
    if (rec.category !== undefined && typeof rec.category !== "string") return { valid: false, reason: "category должен быть строкой" };
    if (rec.cloud !== undefined && typeof rec.cloud !== "boolean") return { valid: false, reason: "cloud должен быть boolean" };
    return { valid: true, reason: "" };
  },

  _shImportSetStrategy(strategy) {
    if (!this._shImport) return;
    this._shImport.strategy = strategy;
    for (const r of this._shImport.records || []) {
      if (r.status === "conflict") r.action = strategy;
    }
    this.renderContent();
  },

  _shImportSetAction(idx, action) {
    const imp = this._shImport;
    if (!imp || !imp.records) return;
    const r = imp.records[idx];
    if (!r) return;
    r.action = action || "skip";
    const el = this.shadowRoot && this.shadowRoot.querySelector(`#sh-import-list`);
    if (el) el.innerHTML = this._renderShImportRows();
  },

  _shImportResolveName(baseKey) {
    const existing = SIGNAL_HINTS || {};
    const reserved = (this._shImport && this._shImport._reservedNames) || new Set();
    return ioResolveName(baseKey, existing, reserved, true);
  },

  _renderShImportRows() {
    const imp = this._shImport;
    if (!imp) return "";
    return imp.records.map((r, idx) => {
      let badge = "";
      let keyOut = r.key;
      const action = r.action || imp.strategy || "skip";
      if (r.status === "new") badge = `<span class="badge usage">новый</span>`;
      else if (r.status === "conflict") {
        if (action === "replace") badge = `<span class="badge unclear">заменит</span>`;
        else if (action === "rename") {
          keyOut = this._shImportResolveName(r.key);
          badge = `<span class="badge unclear">→ ${esc(keyOut)}</span>`;
        } else badge = `<span class="badge">пропуск (конфликт)</span>`;
      } else if (r.status === "invalid") {
        badge = `<span class="badge err">невалиден: ${esc(r.reason)}</span>`;
      }
      const rec = r.record || {};
      const conflictBlock = r.status === "conflict" ? ioRenderConflictBlock(r) : "";
      const actionSel = r.status === "conflict"
        ? `
          <select class="ui-filter-select" style="height:26px; padding:0 4px; font-size:12px;"
            onchange="this.getRootNode().host._shImportSetAction(${idx}, this.value)">
            <option value="skip" ${action === "skip" ? "selected" : ""}>пропустить</option>
            <option value="replace" ${action === "replace" ? "selected" : ""}>заменить</option>
            <option value="rename" ${action === "rename" ? "selected" : ""}>переименовать</option>
          </select>
        `
        : "";
      return `
        <div style="margin-bottom:6px;">
          <div class="pick-row" style="cursor:default;">
            <span class="name">${esc(keyOut)}</span>
            <span class="sig">${esc(rec.type || "—")} · ${esc(rec.name || "—")}</span>
            <span class="type">${badge}${actionSel}</span>
          </div>
          ${conflictBlock}
        </div>
      `;
    }).join("");
  },

  renderSignalHintsImportPreviewPage() {
    const imp = this._shImport;
    if (!imp || !imp.summaryReady) return this.renderSignalHintsImportPage();
    const strategy = imp.strategy || "skip";

    const warningHtml = imp.warnings.length
      ? `<div style="background:#fde68a; color:#92400e; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:13px;">
          <b>Предупреждения:</b>
          <ul style="margin:4px 0 0 18px;">${imp.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
        </div>`
      : "";

    const strategyUi = imp.conflictCount ? `
      <div class="meta-block">
        <div class="meta-title">Действие по умолчанию для конфликтов</div>
        <label style="display:block; margin-bottom:4px;">
          <input type="radio" name="sh-imp-strategy" value="skip" ${strategy === "skip" ? "checked" : ""}
            onchange="this.getRootNode().host._shImportSetStrategy('skip')">
          Пропустить (существующий ключ не трогать)
        </label>
        <label style="display:block; margin-bottom:4px;">
          <input type="radio" name="sh-imp-strategy" value="replace" ${strategy === "replace" ? "checked" : ""}
            onchange="this.getRootNode().host._shImportSetStrategy('replace')">
          Заменить (записать загружаемую версию поверх)
        </label>
        <label style="display:block;">
          <input type="radio" name="sh-imp-strategy" value="rename" ${strategy === "rename" ? "checked" : ""}
            onchange="this.getRootNode().host._shImportSetStrategy('rename')">
          Переименовать (суффикс -import, -import-2, …)
        </label>
        <div class="hint" style="margin-top:4px;">Можно переопределить действие для каждого конфликта в списке ниже.</div>
      </div>
    ` : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openSignalHintsImport()">← Назад</button>
          <span class="page-title">Предпросмотр загрузки базы ключей</span>
          <button class="ui-filter-btn primary" ${imp.total > 0 ? "" : "disabled"}
            onclick="this.getRootNode().host._shImportApply()">Загрузить</button>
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
        </div>
        ${strategyUi}
        <div class="meta-block">
          <div class="meta-title">Записи</div>
          <div class="list-scroll" id="sh-import-list">${this._renderShImportRows() || `<div class="hint" style="padding:8px;">Ключей в файле нет.</div>`}</div>
        </div>
      </div>
    `;
  },

  async _shImportApply() {
    const imp = this._shImport;
    if (!imp) return;
    try { this._lastSignalHintsSnapshot = JSON.parse(JSON.stringify(SIGNAL_HINTS)); }
    catch { this._lastSignalHintsSnapshot = null; }

    const result = { added: [], replaced: [], renamed: [], skipped: [], invalid: [], prevByName: {}, importedByName: {} };
    for (const r of imp.records) {
      if (r.status === "invalid") { result.invalid.push({ key: r.key, reason: r.reason }); continue; }
      if (r.status === "new") {
        SIGNAL_HINTS[r.key] = r.record;
        result.added.push(r.key);
        result.importedByName[r.key] = r.record;
        continue;
      }
      const action = r.action || imp.strategy || "skip";
      if (action === "skip") { result.skipped.push({ key: r.key, reason: "конфликт, действие «пропустить»" }); continue; }
      if (action === "replace") {
        result.prevByName[r.key] = r.existing;
        SIGNAL_HINTS[r.key] = r.record;
        result.replaced.push(r.key);
        result.importedByName[r.key] = r.record;
        continue;
      }
      if (action === "rename") {
        const newKey = this._shImportResolveName(r.key);
        SIGNAL_HINTS[newKey] = r.record;
        result.renamed.push({ from: r.key, to: newKey });
        result.importedByName[newKey] = r.record;
        continue;
      }
    }
    this.markDirty();
    await this.saveSignalHints();
    this._shImportResult = { ...result, saved: true, fileName: imp.fileName, snapshotAvailable: !!this._lastSignalHintsSnapshot };
    this._shImport = null;
    this.currentView = "signal-hints-import-result";
    this.renderContent();
  },

  renderSignalHintsImportResultPage() {
    const res = this._shImportResult;
    if (!res) return this.renderSignalHintsImportPage();
    const skipped = res.skipped.map(s => `<li>${esc(s.key)} — ${esc(s.reason)}</li>`).join("");
    const invalid = res.invalid.map(s => `<li>${esc(s.key)} — ${esc(s.reason)}</li>`).join("");
    const renamed = res.renamed.map(s => `<li>${esc(s.from)} → ${esc(s.to)}</li>`).join("");
    const added = res.added.map(k => `<li>${esc(k)}</li>`).join("");
    const replaced = res.replaced.map(k => `<li>${esc(k)}</li>`).join("");
    const undoBtn = res.snapshotAvailable
      ? `<button class="ui-filter-btn danger" onclick="this.getRootNode().host._shImportUndo()">Отменить загрузку</button>`
      : "";
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openSignalHintsImport()">← К загрузке</button>
          <span class="page-title">Загрузка базы ключей завершена</span>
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
        </div>
      </div>
    `;
  },

  _shImportUndo() {
    if (!this._lastSignalHintsSnapshot) return;
    if (!confirm("Отменить последнюю загрузку базы ключей? Ключи в редакторе вернутся к состоянию до загрузки; чтобы откатить и на диске — после отмены нажмите «Сохранить базу».")) return;
    for (const k of Object.keys(SIGNAL_HINTS)) delete SIGNAL_HINTS[k];
    for (const [k, v] of Object.entries(this._lastSignalHintsSnapshot)) SIGNAL_HINTS[k] = v;
    this._lastSignalHintsSnapshot = null;
    this.markDirty();
    this._shImportResult = null;
    this.currentView = null;
    this.currentTab = "signals";
    this.renderContent();
  },
};