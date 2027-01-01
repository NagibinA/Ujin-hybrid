// ui/views_templates_io.js
import { esc, renderSelect } from "./helpers.js";
import { TYPES, TYPE_TO_DOMAIN, isDeviceClassAllowed } from "./constants.js";
import {
  IO_FORMAT_VERSION, IO_IMPORT_MAX_BYTES, IO_KEY_RE, ioDateStamp,
  ioDiffRecords, ioRenderConflictBlock, ioResolveName, ioShortValue,
} from "./io_common.js";

const TPL_FORMAT_VERSION = IO_FORMAT_VERSION;
const TPL_IMPORT_MAX_BYTES = IO_IMPORT_MAX_BYTES;
const TPL_KEY_RE = IO_KEY_RE;

export const templateIoViews = {
  _tplExportDateStamp() { return ioDateStamp(); },

  openTemplateExport() {
    if (!this.manifest || !this.manifest._templates) { alert("Шаблоны не загружены."); return; }
    this.currentTab = "templates";
    this._tplExport = { mode: "all", selected: new Set(), error: "", search: "", typeFilter: "" };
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
    this._tplExport.selected = new Set(Object.keys(this.manifest._templates || {}));
    this._tplExportRerenderKeepScroll();
  },

  _tplExportClear() {
    if (!this._tplExport) return;
    this._tplExport.selected = new Set();
    this._tplExportRerenderKeepScroll();
  },

  _bindTemplateExportPage() {},

  _renderTplExportRows() {
    const ex = this._tplExport || { mode: "all", selected: new Set() };
    const templates = this.manifest._templates || {};
    const q = (ex.search || "").toLowerCase();
    const tf = ex.typeFilter || "";
    const keys = Object.keys(templates).filter((key) => {
      const tpl = templates[key] || {};
      if (tf && (tpl.type || "") !== tf) return false;
      if (!q) return true;
      const hay = `${key} ${tpl.signal || ""} ${tpl.type || ""} ${tpl.name || ""} ${tpl.name_key || ""}`.toLowerCase();
      return hay.includes(q);
    }).sort();
    if (keys.length === 0) return `<div class="hint" style="padding:8px;">Нет подходящих шаблонов.</div>`;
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
    const typeSel = renderSelect(["", ...TYPES], ex.typeFilter || "", `this.getRootNode().host._tplExportTypeFilter(this.value)`);
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Выгрузка шаблонов</span>
          <button id="tpl-export-btn" class="ui-filter-btn primary" ${canExportSelected ? "" : "disabled"}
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
            <div class="ui-filter-row">
              <button class="ui-filter-btn" onclick="this.getRootNode().host._tplExportSelectAll()">выбрать все</button>
              <button class="ui-filter-btn" onclick="this.getRootNode().host._tplExportClear()">снять выделение</button>
              <input class="ui-filter-input" type="text" placeholder="Поиск по ключу / signal / типу / названию..."
                value="${esc(ex.search || "")}" oninput="this.getRootNode().host._tplExportSearchInput(this.value)">
              <div class="ui-filter-select">${typeSel}</div>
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
    if (part && keys.length === 0) { alert("Не выбрано ни одного шаблона."); return; }
    const outTemplates = {};
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(templates, k)) outTemplates[k] = templates[k];
    }
    const payload = { ujin_templates: TPL_FORMAT_VERSION, exported_at: new Date().toISOString(), templates: outTemplates };
    const fileName = part
      ? `ujin-templates-${this._tplExportDateStamp()}-part.json`
      : `ujin-templates-${this._tplExportDateStamp()}.json`;
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._tplExport = null; this.currentView = null;
      this._setStatus("✓", "ok"); this.renderContent();
    } catch (e) { alert("Не удалось выгрузить шаблоны: " + (e.message || e)); }
  },

  openTemplateImport() {
    if (!this.manifest || !this.manifest._templates) { alert("База не загружена."); return; }
    this.currentTab = "templates";
    this._tplImport = {
      fileName: "", raw: null, records: [], strategy: "skip", error: "", warnings: [],
      total: 0, newCount: 0, conflictCount: 0, invalidCount: 0, summaryReady: false,
    };
    this.currentView = "template-import";
    this.renderContent();
  },

  _bindTemplateImportPage() {},

  renderTemplateImportPage() {
    const imp = this._tplImport || {};
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Загрузка шаблонов из файла</span>
        </div>
        <div class="meta-block">
          <div class="meta-title">Файл шаблонов</div>
          <div class="hint" style="margin-bottom:8px;">Выберите JSON-файл выгрузки шаблонов (формат <code>ujin_templates</code>, до 5 МБ).</div>
          <button class="ui-filter-btn primary" onclick="this.getRootNode().host._tplImportPickFile()">Выбрать файл…</button>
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
        this.renderContent(); return;
      }
      const reader = new FileReader();
      reader.onload = () => this._tplImportParse(String(reader.result || ""), file.name);
      reader.onerror = () => { this._tplImport.error = "Не удалось прочитать файл."; this.renderContent(); };
      reader.readAsText(file);
    };
    input.click();
  },

  _tplImportParse(text, fileName) {
    const imp = this._tplImport;
    if (!imp) return;
    imp.fileName = fileName || "";
    imp.error = ""; imp.warnings = [];

    let data;
    try { data = JSON.parse(text); }
    catch (e) { imp.error = "Ошибка разбора JSON: " + (e.message || e); imp.summaryReady = false; this.renderContent(); return; }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      imp.error = "Не похоже на файл шаблонов UJIN: ожидается JSON-объект.";
      imp.summaryReady = false; this.renderContent(); return;
    }
    if (!Object.prototype.hasOwnProperty.call(data, "templates")) {
      imp.error = "Не похоже на файл шаблонов UJIN: нет поля templates.";
      imp.summaryReady = false; this.renderContent(); return;
    }
    const ver = data.ujin_templates;
    if (ver === undefined || ver === null) {
      imp.warnings.push("Устаревший формат: нет поля ujin_templates — интерпретируем как версию 1.");
    } else if (typeof ver !== "number" || !isFinite(ver)) {
      imp.error = "Некорректное поле ujin_templates (ожидается число).";
      imp.summaryReady = false; this.renderContent(); return;
    } else if (ver > TPL_FORMAT_VERSION) {
      imp.error = `Формат создан более новой версией редактора (ujin_templates=${ver}, поддерживается до ${TPL_FORMAT_VERSION}).`;
      imp.summaryReady = false; this.renderContent(); return;
    }
    const tpls = data.templates;
    if (!tpls || typeof tpls !== "object" || Array.isArray(tpls)) {
      imp.error = "Поле templates должно быть объектом «ключ → шаблон».";
      imp.summaryReady = false; this.renderContent(); return;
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
        records.push({ key, record: rec, status: "invalid", reason: val.reason, action: "skip" });
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(existing, key)) {
        conflictCount += 1;
        records.push({
          key, record: rec, existing: existing[key],
          status: "conflict", reason: "", action: imp.strategy || "skip",
        });
      } else {
        newCount += 1;
        records.push({ key, record: rec, status: "new", reason: "", action: "add" });
      }
    }

    imp.raw = data; imp.records = records;
    imp.total = records.length; imp.newCount = newCount;
    imp.conflictCount = conflictCount; imp.invalidCount = invalidCount;
    imp.summaryReady = true;
    this.currentView = "template-import-preview";
    this.renderContent();
  },

  _tplValidateRecord(key, rec) {
    if (typeof key !== "string" || !key) return { valid: false, reason: "пустой ключ" };
    if (!TPL_KEY_RE.test(key)) return { valid: false, reason: "ключ содержит пробелы или начинается с точки" };
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) return { valid: false, reason: "запись шаблона не объект" };
    const type = rec.type;
    if (!type || typeof type !== "string" || !TYPES.includes(type)) return { valid: false, reason: `неизвестный type: ${String(type)}` };
    if (!(type in TYPE_TO_DOMAIN)) return { valid: false, reason: `тип ${type} не поддерживается редактором` };
    if (rec.device_class && !isDeviceClassAllowed(type, rec.device_class)) {
      return { valid: false, reason: `device_class «${String(rec.device_class)}» не совместим с типом ${type}` };
    }
    if (rec.features !== undefined) {
      const f = rec.features;
      const ok = (f && typeof f === "object" && !Array.isArray(f)) || Array.isArray(f);
      if (!ok) return { valid: false, reason: "features должен быть объектом (или массивом)" };
    }
    if (rec.value_map !== undefined) {
      const vm = rec.value_map;
      if (!vm || typeof vm !== "object" || Array.isArray(vm)) return { valid: false, reason: "value_map должен быть объектом" };
    }
    if (rec.options !== undefined) {
      const opts = rec.options;
      if (!Array.isArray(opts)) return { valid: false, reason: "options должен быть массивом" };
      for (const o of opts) {
        if (!o || typeof o !== "object" || Array.isArray(o)) return { valid: false, reason: "элемент options должен быть объектом {value,label}" };
      }
    }
    return { valid: true, reason: "" };
  },

  _tplImportSetStrategy(strategy) {
    if (!this._tplImport) return;
    this._tplImport.strategy = strategy;
    for (const r of this._tplImport.records || []) {
      if (r.status === "conflict") r.action = strategy;
    }
    this.renderContent();
  },

  _tplImportSetAction(idx, action) {
    const imp = this._tplImport;
    if (!imp || !imp.records) return;
    const r = imp.records[idx];
    if (!r) return;
    r.action = action || "skip";
    const el = this.shadowRoot && this.shadowRoot.querySelector(`#tpl-import-list`);
    if (el) el.innerHTML = this._renderTplImportRows();
  },

  _tplImportResolveName(baseKey) {
    const existing = this.manifest._templates || {};
    const reserved = (this._tplImport && this._tplImport._reservedNames) || new Set();
    return ioResolveName(baseKey, existing, reserved, true);
  },

  _tplShortValue(v) { return ioShortValue(v); },
  _tplDiffRecords(existing, incoming) { return ioDiffRecords(existing, incoming); },
  _tplRenderConflictBlock(r) { return ioRenderConflictBlock(r); },

  _renderTplImportRows() {
    const imp = this._tplImport;
    if (!imp) return "";
    return imp.records.map((r, idx) => {
      let badge = "";
      let keyOut = r.key;
      const action = r.action || imp.strategy || "skip";
      if (r.status === "new") badge = `<span class="badge usage">новый</span>`;
      else if (r.status === "conflict") {
        if (action === "replace") badge = `<span class="badge unclear">заменит</span>`;
        else if (action === "rename") {
          keyOut = this._tplImportResolveName(r.key);
          badge = `<span class="badge unclear">→ ${esc(keyOut)}</span>`;
        } else badge = `<span class="badge">пропуск (конфликт)</span>`;
      } else if (r.status === "invalid") {
        badge = `<span class="badge err">невалиден: ${esc(r.reason)}</span>`;
      }
      const tpl = r.record || {};
      const conflictBlock = r.status === "conflict" ? this._tplRenderConflictBlock(r) : "";
      const actionSel = r.status === "conflict"
        ? `
          <select class="ui-filter-select" style="height:26px; padding:0 4px; font-size:12px;"
            onchange="this.getRootNode().host._tplImportSetAction(${idx}, this.value)">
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
            <span class="sig">${esc(tpl.signal || "—")} · ${esc(tpl.type || "")}</span>
            <span class="type">${badge}${actionSel}</span>
          </div>
          ${conflictBlock}
        </div>
      `;
    }).join("");
  },

  renderTemplateImportPreviewPage() {
    const imp = this._tplImport;
    if (!imp || !imp.summaryReady) return this.renderTemplateImportPage();
    const strategy = imp.strategy || "skip";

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
          <div class="meta-title">Действие по умолчанию для конфликтов</div>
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
          <div class="hint" style="margin-top:4px;">Можно переопределить действие для каждого конфликта в списке ниже.</div>
        </div>
      `
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openTemplateImport()">← Назад</button>
          <span class="page-title">Предпросмотр загрузки шаблонов</span>
          <button class="ui-filter-btn primary" ${imp.total > 0 ? "" : "disabled"}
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
          <div class="list-scroll" id="tpl-import-list">${this._renderTplImportRows() || `<div class="hint" style="padding:8px;">Шаблонов в файле нет.</div>`}</div>
        </div>
      </div>
    `;
  },

  async _tplImportApply() {
    const imp = this._tplImport;
    if (!imp || !this.manifest) return;
    if (!this.manifest._templates) this.manifest._templates = {};
    try { this._lastTemplateImportSnapshot = JSON.parse(JSON.stringify(this.manifest._templates)); }
    catch { this._lastTemplateImportSnapshot = null; }

    const result = { added: [], replaced: [], renamed: [], skipped: [], invalid: [], prevByName: {} };
    for (const r of imp.records) {
      if (r.status === "invalid") { result.invalid.push({ key: r.key, reason: r.reason }); continue; }
      if (r.status === "new") {
        this.manifest._templates[r.key] = r.record;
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
        this.manifest._templates[r.key] = r.record;
        result.replaced.push(r.key);
        continue;
      }
      if (action === "rename") {
        const newKey = this._tplImportResolveName(r.key);
        this.manifest._templates[newKey] = r.record;
        result.renamed.push({ from: r.key, to: newKey });
        continue;
      }
    }

    this.markDirty();
    const saved = await this.saveManifestOnly();

    this._tplImportResult = {
      ...result, saved, fileName: imp.fileName,
      snapshotAvailable: !!this._lastTemplateImportSnapshot,
      importedByName: Object.fromEntries(
        (imp.records || [])
          .filter(r => r.status === "new" || (r.action === "replace" && r.status === "conflict"))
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
          <summary style="cursor:pointer; font-size:12px; color:#1f3b57;"><b>+ ${esc(k)}</b> (новый)</summary>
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
          <summary style="cursor:pointer; font-size:12px; color:#92400e;"><b>~ ${esc(k)}</b> (заменён, отличий: ${diffs.length})</summary>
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
      ? `<button class="ui-filter-btn danger" onclick="this.getRootNode().host._tplImportUndo()">Отменить загрузку</button>`
      : "";
    const undoHint = res.snapshotAvailable
      ? `<div class="hint" style="margin-top:4px;">«Отменить загрузку» возвращает шаблоны в редакторе к состоянию до загрузки; чтобы откатить и на диске — после отмены нажмите «Сохранить».</div>`
      : "";
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.openTemplateImport()">← К загрузке</button>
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