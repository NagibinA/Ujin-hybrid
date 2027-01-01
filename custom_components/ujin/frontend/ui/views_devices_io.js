// ui/views_devices_io.js
//
// Выгрузка/загрузка устройств (manifest[devKey]).
// Формат файла: { ujin_devices: 1, exported_at, devices: { key: record } }.

import { esc, renderSelect } from "./helpers.js";
import {
  IO_FORMAT_VERSION,
  IO_IMPORT_MAX_BYTES,
  IO_KEY_RE,
  ioDateStamp,
  ioResolveName,
  ioRenderDeviceDiff,
} from "./io_common.js";

const DEV_FORMAT_VERSION = IO_FORMAT_VERSION;
const DEV_IMPORT_MAX_BYTES = IO_IMPORT_MAX_BYTES;
const DEV_KEY_RE = IO_KEY_RE;

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function countDeviceSignals(dev) {
  if (!isPlainObject(dev)) return 0;
  let n = 0;
  const containers = [dev.base, ...Object.values(dev.versions || {})];
  for (const c of containers) {
    if (!isPlainObject(c)) continue;
    for (const list of Object.values(c)) {
      if (Array.isArray(list)) n += list.length;
    }
  }
  return n;
}

function countDeviceVersions(dev) {
  if (!isPlainObject(dev) || !isPlainObject(dev.versions)) return 0;
  return Object.keys(dev.versions).length;
}

export const deviceIoViews = {
  _devExportDateStamp() { return ioDateStamp(); },

  exportCurrentDevice(devKey) {
    if (!this.manifest || !devKey || !this.manifest[devKey]) { alert("Устройство не найдено."); return; }
    const payload = {
      ujin_devices: DEV_FORMAT_VERSION,
      exported_at: new Date().toISOString(),
      devices: { [devKey]: this.manifest[devKey] },
    };
    const fileName = `ujin-devices-${this._devExportDateStamp()}-${devKey}-part.json`;
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._setStatus("✓", "ok");
    } catch (e) { alert("Не удалось выгрузить устройство: " + (e.message || e)); }
  },

  openDeviceExport() {
    if (!this.manifest) { alert("База не загружена."); return; }
    this.currentTab = "devices";
    this._devExport = { mode: "all", selected: new Set(), search: "", modelFilter: "", error: "" };
    this.currentView = "device-export";
    this.renderContent();
  },

  _devExportKeys() {
    return Object.keys(this.manifest || {}).filter(k => !k.startsWith("_")).sort();
  },

  _devExportModels() {
    const models = new Set();
    for (const k of this._devExportKeys()) {
      const dev = this.manifest[k] || {};
      if (dev.model) models.add(String(dev.model));
    }
    return Array.from(models).sort();
  },

  _devExportFilteredKeys() {
    const ex = this._devExport || {};
    const q = (ex.search || "").toLowerCase();
    const mf = ex.modelFilter || "";
    return this._devExportKeys().filter((key) => {
      const dev = this.manifest[key] || {};
      if (mf && String(dev.model || "") !== mf) return false;
      if (!q) return true;
      const hay = `${key} ${dev.device_name || ""} ${dev.model || ""} ${dev.manufacturer || ""}`.toLowerCase();
      return hay.includes(q);
    });
  },

  _devExportRenderList() {
    const el = this.shadowRoot && this.shadowRoot.getElementById("dev-export-list");
    if (!el) return;
    const st = el.scrollTop || 0;
    el.innerHTML = this._renderDevExportRows();
    el.scrollTop = st;
  },

  _devExportUpdateCounter() {
    const cnt = this.shadowRoot && this.shadowRoot.getElementById("dev-export-count");
    if (cnt && this._devExport) cnt.textContent = String(this._devExport.selected.size);
    const btn = this.shadowRoot && this.shadowRoot.getElementById("dev-export-btn");
    if (btn && this._devExport) {
      btn.disabled = this._devExport.mode === "selected" && this._devExport.selected.size === 0;
    }
  },

  _devExportRerenderKeepScroll() {
    this._devExportRenderList();
    this._devExportUpdateCounter();
  },

  _devExportSearchInput(value) {
    if (!this._devExport) return;
    this._devExport.search = value || "";
    this._devExportRerenderKeepScroll();
  },

  _devExportModelFilter(value) {
    if (!this._devExport) return;
    this._devExport.modelFilter = value || "";
    this._devExportRerenderKeepScroll();
  },

  _devExportSetMode(mode) {
    if (!this._devExport) return;
    this._devExport.mode = mode === "selected" ? "selected" : "all";
    this.renderContent();
  },

  _devExportToggle(key) {
    if (!this._devExport) return;
    if (this._devExport.selected.has(key)) this._devExport.selected.delete(key);
    else this._devExport.selected.add(key);
    this._devExportRerenderKeepScroll();
  },

  _devExportSelectAll() {
    if (!this._devExport) return;
    this._devExport.selected = new Set(this._devExportFilteredKeys());
    this._devExportRerenderKeepScroll();
  },

  _devExportClear() {
    if (!this._devExport) return;
    this._devExport.selected = new Set();
    this._devExportRerenderKeepScroll();
  },

  _renderDevExportRows() {
    const ex = this._devExport || { mode: "all", selected: new Set() };
    const keys = this._devExportFilteredKeys();
    if (keys.length === 0) return `<div class="hint" style="padding:8px;">Нет подходящих устройств.</div>`;
    return keys.map((key) => {
      const dev = this.manifest[key] || {};
      const checked = ex.selected.has(key);
      const model = dev.model || "—";
      const sigs = countDeviceSignals(dev);
      const vers = countDeviceVersions(dev);
      return `
        <div class="pick-row" style="cursor:pointer;" onclick="this.getRootNode().host._devExportToggle('${esc(key)}')">
          <input type="checkbox" ${checked ? "checked" : ""} onclick="event.stopPropagation(); this.getRootNode().host._devExportToggle('${esc(key)}')">
          <span class="name">${esc(key)}</span>
          <span class="sig">${esc(dev.device_name || "—")} · ${esc(model)}</span>
          <span class="type">
            <span class="badge">сигналов: ${sigs}</span>
            <span class="badge usage">версий: ${vers}</span>
          </span>
        </div>
      `;
    }).join("");
  },

  renderDeviceExportPage() {
    const ex = this._devExport || { mode: "all", selected: new Set(), search: "", modelFilter: "" };
    const allKeys = this._devExportKeys();
    const total = allKeys.length;
    const selectedCount = ex.selected.size;
    const canExport = ex.mode === "all" || selectedCount > 0;
    const models = this._devExportModels();
    const modelSel = renderSelect(["", ...models], ex.modelFilter || "", `this.getRootNode().host._devExportModelFilter(this.value)`);
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Выгрузка устройств</span>
          <button id="dev-export-btn" class="ui-filter-btn primary" ${canExport ? "" : "disabled"}
            onclick="this.getRootNode().host.exportDevices(${ex.mode === "all" ? "null" : "Array.from(this.getRootNode().host._devExport.selected)"})">
            Выгрузить
          </button>
        </div>
        <div class="meta-block">
          <div class="meta-title">Что выгрузить</div>
          <div class="row">
            <label>Режим</label>
            <select onchange="this.getRootNode().host._devExportSetMode(this.value)">
              <option value="all" ${ex.mode === "all" ? "selected" : ""}>Все устройства (${total})</option>
              <option value="selected" ${ex.mode === "selected" ? "selected" : ""}>Только выбранные</option>
            </select>
          </div>
          <div class="hint">
            Выгрузка не изменяет базу. Имя файла: <code>ujin-devices-${esc(this._devExportDateStamp())}.json</code>
            ${ex.mode === "selected" ? ` (выбрано: <span id="dev-export-count">${selectedCount}</span>)` : ""}
          </div>
        </div>
        ${ex.mode === "selected" ? `
          <div class="meta-block">
            <div class="meta-title">Выбор устройств</div>
            <div class="ui-filter-row">
              <button class="ui-filter-btn" onclick="this.getRootNode().host._devExportSelectAll()">выбрать все</button>
              <button class="ui-filter-btn" onclick="this.getRootNode().host._devExportClear()">снять выделение</button>
              <input class="ui-filter-input" type="text" placeholder="Поиск по ключу / имени / модели..."
                value="${esc(ex.search || "")}" oninput="this.getRootNode().host._devExportSearchInput(this.value)">
              <div class="ui-filter-select">${modelSel}</div>
            </div>
            <div class="list-scroll" id="dev-export-list">${this._renderDevExportRows()}</div>
          </div>
        ` : ""}
      </div>
    `;
  },

  exportDevices(selectedKeys) {
    if (!this.manifest) return;
    const allKeys = this._devExportKeys();
    const keys = Array.isArray(selectedKeys) ? selectedKeys : allKeys;
    const part = Array.isArray(selectedKeys);
    if (part && keys.length === 0) { alert("Не выбрано ни одного устройства."); return; }
    const devices = {};
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(this.manifest, k) && !k.startsWith("_")) devices[k] = this.manifest[k];
    }
    const payload = { ujin_devices: DEV_FORMAT_VERSION, exported_at: new Date().toISOString(), devices };
    const fileName = part
      ? `ujin-devices-${this._devExportDateStamp()}-part.json`
      : `ujin-devices-${this._devExportDateStamp()}.json`;
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._devExport = null; this.currentView = null;
      this._setStatus("✓", "ok"); this.renderContent();
    } catch (e) { alert("Не удалось выгрузить устройства: " + (e.message || e)); }
  },

  openDeviceImport() {
    if (!this.manifest) { alert("База не загружена."); return; }
    this.currentTab = "devices";
    this._devImport = {
      fileName: "", raw: null, records: [], strategy: "skip", error: "", warnings: [],
      total: 0, newCount: 0, conflictCount: 0, invalidCount: 0, summaryReady: false,
      _reservedNames: new Set(),
    };
    this.currentView = "device-import";
    this.renderContent();
  },

  _bindDeviceImportPage() {},

  renderDeviceImportPage() {
    const imp = this._devImport || {};
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Загрузка устройств из файла</span>
        </div>
        <div class="meta-block">
          <div class="meta-title">Файл устройств</div>
          <div class="hint" style="margin-bottom:8px;">
            Выберите JSON-файл выгрузки устройств (формат <code>ujin_devices</code>, до 5 МБ).
            Шаблоны и модули не затрагиваются.
          </div>
          <button class="ui-filter-btn primary" onclick="this.getRootNode().host._devImportPickFile()">Выбрать файл…</button>
          ${imp.fileName ? `<div class="hint" style="margin-top:6px;">Выбран: <b>${esc(imp.fileName)}</b></div>` : ""}
          ${imp.error ? `<div class="form-error">${esc(imp.error)}</div>` : ""}
        </div>
      </div>
    `;
  },

  _devImportPickFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > DEV_IMPORT_MAX_BYTES) {
        this._devImport.error = `Файл слишком большой (${file.size} байт, максимум ${DEV_IMPORT_MAX_BYTES}).`;
        this.renderContent(); return;
      }
      const reader = new FileReader();
      reader.onload = () => this._devImportParse(String(reader.result || ""), file.name);
      reader.onerror = () => { this._devImport.error = "Не удалось прочитать файл."; this.renderContent(); };
      reader.readAsText(file);
    };
    input.click();
  },

  _devImportParse(text, fileName) {
    const imp = this._devImport;
    if (!imp) return;
    imp.fileName = fileName || "";
    imp.error = ""; imp.warnings = [];

    let data;
    try { data = JSON.parse(text); }
    catch (e) { imp.error = "Ошибка разбора JSON: " + (e.message || e); imp.summaryReady = false; this.renderContent(); return; }

    if (!isPlainObject(data)) {
      imp.error = "Не похоже на файл устройств UJIN: ожидается JSON-объект.";
      imp.summaryReady = false; this.renderContent(); return;
    }
    if (Object.prototype.hasOwnProperty.call(data, "ujin_templates") ||
        Object.prototype.hasOwnProperty.call(data, "templates")) {
      imp.error = "Это файл шаблонов, а не устройств (есть ujin_templates/templates). Загрузите его на вкладке «Шаблоны».";
      imp.summaryReady = false; this.renderContent(); return;
    }
    if (!Object.prototype.hasOwnProperty.call(data, "devices")) {
      imp.error = "Не похоже на файл устройств UJIN: нет поля devices.";
      imp.summaryReady = false; this.renderContent(); return;
    }

    const ver = data.ujin_devices;
    if (ver === undefined || ver === null) {
      imp.warnings.push("Устаревший формат: нет поля ujin_devices — интерпретируем как версию 1.");
    } else if (typeof ver !== "number" || !isFinite(ver)) {
      imp.error = "Некорректное поле ujin_devices (ожидается число).";
      imp.summaryReady = false; this.renderContent(); return;
    } else if (ver > DEV_FORMAT_VERSION) {
      imp.error = `Формат создан более новой версией редактора (ujin_devices=${ver}, поддерживается до ${DEV_FORMAT_VERSION}).`;
      imp.summaryReady = false; this.renderContent(); return;
    }

    const devs = data.devices;
    if (!isPlainObject(devs)) {
      imp.error = "Поле devices должно быть объектом «ключ → устройство».";
      imp.summaryReady = false; this.renderContent(); return;
    }

    const existingKeys = new Set(Object.keys(this.manifest || {}).filter(k => !k.startsWith("_")));
    const reserved = new Set(existingKeys);
    for (const k of Object.keys(devs)) reserved.add(k);
    imp._reservedNames = reserved;

    const records = [];
    let newCount = 0, conflictCount = 0, invalidCount = 0;

    for (const key of Object.keys(devs)) {
      const rec = devs[key];
      const val = this._devValidateRecord(key, rec);
      if (!val.valid) {
        invalidCount += 1;
        records.push({ key, record: rec, status: "invalid", reason: val.reason, action: "skip" });
        continue;
      }
      if (existingKeys.has(key)) {
        conflictCount += 1;
        records.push({
          key, record: rec, existing: this.manifest[key],
          status: "conflict", reason: "", action: imp.strategy || "skip",
        });
      } else {
        newCount += 1;
        records.push({ key, record: rec, status: "new", reason: "", action: "add" });
      }
    }

    const missingTpl = this._devCollectMissingTemplates(devs);
    if (missingTpl.length > 0) {
      const shown = missingTpl.slice(0, 20).join(", ");
      const more = missingTpl.length > 20 ? ` … (всего ${missingTpl.length})` : "";
      imp.warnings.push(`ссылки на отсутствующие шаблоны: ${shown}${more}`);
    }

    imp.raw = data; imp.records = records;
    imp.total = records.length; imp.newCount = newCount;
    imp.conflictCount = conflictCount; imp.invalidCount = invalidCount;
    imp.summaryReady = true;
    this.currentView = "device-import-preview";
    this.renderContent();
  },

  _devCollectMissingTemplates(devs) {
    const templates = (this.manifest && this.manifest._templates) || {};
    const missing = new Set();
    for (const rec of Object.values(devs || {})) {
      if (!isPlainObject(rec)) continue;
      const containers = [rec.base, ...Object.values(rec.versions || {})];
      for (const c of containers) {
        if (!isPlainObject(c)) continue;
        for (const list of Object.values(c)) {
          if (!Array.isArray(list)) continue;
          for (const ref of list) {
            if (typeof ref === "string" && ref && !templates[ref]) missing.add(ref);
          }
        }
      }
    }
    return Array.from(missing).sort();
  },

  _devValidateRecord(key, rec) {
    if (typeof key !== "string" || !key) return { valid: false, reason: "пустой ключ" };
    if (!DEV_KEY_RE.test(key)) return { valid: false, reason: "ключ содержит пробелы или начинается с точки" };
    if (!isPlainObject(rec)) return { valid: false, reason: "запись устройства не объект" };
    if (rec.device_name !== undefined && typeof rec.device_name !== "string") return { valid: false, reason: "device_name должен быть строкой" };
    if (rec.model !== undefined && typeof rec.model !== "string") return { valid: false, reason: "model должен быть строкой" };
    if (rec.base !== undefined) {
      if (!isPlainObject(rec.base)) return { valid: false, reason: "base должен быть объектом" };
      for (const [sec, list] of Object.entries(rec.base)) {
        if (!Array.isArray(list)) return { valid: false, reason: `base.${sec} должен быть массивом` };
      }
    }
    if (rec.versions !== undefined) {
      if (!isPlainObject(rec.versions)) return { valid: false, reason: "versions должен быть объектом" };
      for (const [vid, v] of Object.entries(rec.versions)) {
        if (!isPlainObject(v)) return { valid: false, reason: `versions.${vid} должен быть объектом` };
        for (const [sec, list] of Object.entries(v)) {
          if (!Array.isArray(list)) return { valid: false, reason: `versions.${vid}.${sec} должен быть массивом` };
        }
      }
    }
    return { valid: true, reason: "" };
  },

  _devImportSetStrategy(strategy) {
    if (!this._devImport) return;
    this._devImport.strategy = strategy;
    for (const r of this._devImport.records || []) {
      if (r.status === "conflict") r.action = strategy;
    }
    this.renderContent();
  },

  _devImportSetAction(idx, action) {
    const imp = this._devImport;
    if (!imp || !imp.records) return;
    const r = imp.records[idx];
    if (!r) return;
    r.action = action || "skip";
    const el = this.shadowRoot && this.shadowRoot.querySelector(`#dev-import-list`);
    if (el) el.innerHTML = this._renderDevImportRows();
  },

  _devImportResolveName(baseKey) {
    const existing = this.manifest || {};
    const reserved = (this._devImport && this._devImport._reservedNames) || new Set();
    return ioResolveName(baseKey, existing, reserved, true);
  },

  _devRenderConflictBlock(r) {
    return ioRenderDeviceDiff(r, this.manifest._templates || {});
  },

  _renderDevImportRows() {
    const imp = this._devImport;
    if (!imp) return "";
    return imp.records.map((r, idx) => {
      let badge = "";
      let keyOut = r.key;
      const action = r.action || imp.strategy || "skip";
      if (r.status === "new") badge = `<span class="badge usage">новый</span>`;
      else if (r.status === "conflict") {
        if (action === "replace") badge = `<span class="badge unclear">заменит</span>`;
        else if (action === "rename") {
          keyOut = this._devImportResolveName(r.key);
          badge = `<span class="badge unclear">→ ${esc(keyOut)}</span>`;
        } else badge = `<span class="badge">пропуск (конфликт)</span>`;
      } else if (r.status === "invalid") {
        badge = `<span class="badge err">невалиден: ${esc(r.reason)}</span>`;
      }
      const dev = r.record || {};
      const model = dev.model || "—";
      const sigs = countDeviceSignals(dev);
      const vers = countDeviceVersions(dev);
      const conflictBlock = r.status === "conflict" ? this._devRenderConflictBlock(r) : "";
      const actionSel = r.status === "conflict"
        ? `
          <select class="ui-filter-select" style="height:26px; padding:0 4px; font-size:12px;"
            onchange="this.getRootNode().host._devImportSetAction(${idx}, this.value)">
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
            <span class="sig">${esc(dev.device_name || "—")} · ${esc(model)}</span>
            <span class="type">
              <span class="badge">сигналов: ${sigs}</span>
              <span class="badge usage">версий: ${vers}</span>
              ${badge}
              ${actionSel}
            </span>
          </div>
          ${conflictBlock}
        </div>
      `;
    }).join("");
  },

  renderDeviceImportPreviewPage() {
    const imp = this._devImport;
    if (!imp || !imp.summaryReady) return this.renderDeviceImportPage();
    const strategy = imp.strategy || "skip";

    const warningHtml = imp.warnings.length
      ? `<div style="background:#fde68a; color:#92400e; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:13px;">
          <b>Предупреждения:</b>
          <ul style="margin:4px 0 0 18px;">${imp.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
        </div>`
      : "";

    const strategyUi = imp.conflictCount
      ? `
        <div class="meta-block">
          <div class="meta-title">Действие по умолчанию для конфликтов</div>
          <label style="display:block; margin-bottom:4px;">
            <input type="radio" name="dev-imp-strategy" value="skip" ${strategy === "skip" ? "checked" : ""}
              onchange="this.getRootNode().host._devImportSetStrategy('skip')">
            Пропустить (существующее устройство не трогать)
          </label>
          <label style="display:block; margin-bottom:4px;">
            <input type="radio" name="dev-imp-strategy" value="replace" ${strategy === "replace" ? "checked" : ""}
              onchange="this.getRootNode().host._devImportSetStrategy('replace')">
            Заменить (записать загружаемую версию поверх)
          </label>
          <label style="display:block;">
            <input type="radio" name="dev-imp-strategy" value="rename" ${strategy === "rename" ? "checked" : ""}
              onchange="this.getRootNode().host._devImportSetStrategy('rename')">
            Переименовать (суффикс -import, -import-2, …)
          </label>
          <div class="hint" style="margin-top:4px;">Можно переопределить действие для каждого конфликта в списке ниже.</div>
        </div>
      `
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openDeviceImport()">← Назад</button>
          <span class="page-title">Предпросмотр загрузки устройств</span>
          <button class="ui-filter-btn primary" ${imp.total > 0 ? "" : "disabled"}
            onclick="this.getRootNode().host._devImportApply()">Загрузить</button>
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
          <div class="list-scroll" id="dev-import-list">${this._renderDevImportRows() || `<div class="hint" style="padding:8px;">Устройств в файле нет.</div>`}</div>
        </div>
      </div>
    `;
  },

  _devSnapshotDevices() {
    const snap = {};
    if (!this.manifest) return snap;
    for (const [k, v] of Object.entries(this.manifest)) {
      if (k.startsWith("_")) continue;
      try { snap[k] = JSON.parse(JSON.stringify(v)); } catch { snap[k] = v; }
    }
    return snap;
  },

  async _devImportApply() {
    const imp = this._devImport;
    if (!imp || !this.manifest) return;

    this._lastDeviceImportSnapshot = this._devSnapshotDevices();

    const result = { added: [], replaced: [], renamed: [], skipped: [], invalid: [], prevByName: {} };

    for (const r of imp.records) {
      if (r.status === "invalid") { result.invalid.push({ key: r.key, reason: r.reason }); continue; }
      if (r.status === "new") {
        this.manifest[r.key] = r.record;
        result.added.push(r.key);
        continue;
      }
      const action = r.action || imp.strategy || "skip";
      if (action === "skip") {
        result.skipped.push({ key: r.key, reason: "конфликт, действие «пропустить»" });
        continue;
      }
      if (action === "replace") {
        result.prevByName[r.key] = r.existing;
        this.manifest[r.key] = r.record;
        result.replaced.push(r.key);
        continue;
      }
      if (action === "rename") {
        const newKey = this._devImportResolveName(r.key);
        this.manifest[newKey] = r.record;
        result.renamed.push({ from: r.key, to: newKey });
        continue;
      }
    }

    this.markDirty();
    const saved = await this.saveManifestOnly();

    this._devImportResult = {
      ...result,
      saved,
      fileName: imp.fileName,
      snapshotAvailable: !!this._lastDeviceImportSnapshot,
      importedByName: Object.fromEntries(
        (imp.records || [])
          .filter(r => r.status === "new" || (r.action === "replace" && r.status === "conflict"))
          .map(r => [r.key, r.record])
      ),
    };
    this._devImport = null;
    this.currentView = "device-import-result";
    this.renderContent();
  },

  _devDiffRecords(existing, incoming) {
    // оставлено для совместимости (используется в _devImportChangesHtml)
    const ex = existing && typeof existing === "object" ? existing : {};
    const inc = incoming && typeof incoming === "object" ? incoming : {};
    const fields = Array.from(new Set([...Object.keys(ex), ...Object.keys(inc)])).sort();
    const out = [];
    for (const f of fields) {
      const a = ex[f], b = inc[f];
      let same = false;
      try { same = JSON.stringify(a) === JSON.stringify(b); } catch { same = String(a) === String(b); }
      if (same) continue;
      out.push({
        field: f,
        existing: a === undefined ? "— (нет)" : ioShortValue(a),
        incoming: b === undefined ? "— (нет)" : ioShortValue(b),
      });
    }
    return out;
  },

  _devImportChangesHtml(res) {
    const importedByName = res.importedByName || {};
    const prevByName = res.prevByName || {};
    const items = [];
    for (const k of res.added) {
      const rec = importedByName[k];
      if (!rec) continue;
      items.push(`
        <details style="margin:4px 0;">
          <summary style="cursor:pointer; font-size:12px; color:#1f3b57;"><b>+ ${esc(k)}</b> (новый)</summary>
          <pre style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:200px; overflow:auto; margin:4px 0 0 0; white-space:pre;">${esc(JSON.stringify(rec, null, 2))}</pre>
        </details>
      `);
    }
    for (const k of res.replaced) {
      const rec = importedByName[k];
      if (!rec) continue;
      const prev = prevByName[k];
      items.push(`
        <details style="margin:4px 0;">
          <summary style="cursor:pointer; font-size:12px; color:#92400e;"><b>~ ${esc(k)}</b> (заменён)</summary>
          <div style="margin-top:4px;">${ioRenderDeviceDiff({ existing: prev, record: rec }, this.manifest._templates || {})}</div>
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

  renderDeviceImportResultPage() {
    const res = this._devImportResult;
    if (!res) return this.renderDeviceImportPage();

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
      ? `<button class="ui-filter-btn danger" onclick="this.getRootNode().host._devImportUndo()">Отменить загрузку</button>`
      : "";

    const undoHint = res.snapshotAvailable
      ? `<div class="hint" style="margin-top:4px;">«Отменить загрузку» возвращает устройства в редакторе к состоянию до загрузки; чтобы откатить и на диске — после отмены нажмите «Сохранить».</div>`
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openDeviceImport()">← К загрузке</button>
          <span class="page-title">Загрузка устройств завершена</span>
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
          ${this._devImportChangesHtml(res)}
          ${details}
        </div>
      </div>
    `;
  },

  _devImportUndo() {
    if (!this._lastDeviceImportSnapshot) return;
    if (!confirm("Отменить последнюю загрузку устройств? Устройства в редакторе вернутся к состоянию до загрузки; чтобы откатить и на диске — после отмены нажмите «Сохранить».")) return;
    const snap = this._lastDeviceImportSnapshot;
    for (const k of Object.keys(this.manifest || {})) {
      if (k.startsWith("_")) continue;
      delete this.manifest[k];
    }
    for (const [k, v] of Object.entries(snap)) this.manifest[k] = v;
    this._lastDeviceImportSnapshot = null;
    this.markDirty();
    this._devImportResult = null;
    this.currentView = null;
    this.currentTab = "devices";
    this.renderContent();
  },
};