// ui/views_choose.js
import { esc, renderSelect, templateCategoryError } from "./helpers.js";

const SECTIONS = [
  "sensors", "binary_sensors", "switches", "numbers", "selects",
  "buttons", "lights", "valves", "climate", "texts", "covers", "meters",
];

const SECTION_TO_TYPE = {
  sensors: "sensor",
  binary_sensors: "binary_sensor",
  switches: "switch",
  numbers: "number",
  selects: "select",
  buttons: "button",
  lights: "light",
  valves: "valve",
  climate: "climate",
  texts: "text",
  covers: "cover",
  meters: "sensor",
};

export const chooseViews = {
  openChooseTemplate(devKey, containerType, versionId, section) {
    this.currentDevice = devKey;
    this._choose = {
      devKey,
      containerType,
      versionId,
      section,
      search: "",
      forDevice: false,
    };
    this.currentView = "choose-template";
    this.renderContent();
  },

  openChooseTemplateForDevice(devKey) {
    this.currentDevice = devKey;
    this._choose = {
      devKey,
      containerType: "base",
      versionId: "base",
      section: "sensors",
      search: "",
      forDevice: true,
    };
    this.currentView = "choose-template";
    this.renderContent();
  },

  openChoosePhoto(devKey) {
    this._choose = { devKey };
    this.currentView = "choose-photo";
    this.renderContent();
  },

  _chooseSetSearch(value) {
    if (this._choose) this._choose.search = value;
  },

  _chooseSetSection(value) {
    if (this._choose) this._choose.section = value;
  },

  _chooseSetVersion(value) {
    if (this._choose) this._choose.versionId = value;
  },

  _chooseTemplateSearchInput(value) {
    this._chooseSetSearch(value);
    const grid = this.shadowRoot.querySelector("#choose-template-list");
    if (!grid) return;
    grid.innerHTML = this._renderChooseTemplateRows();
  },

  _chooseTargetContainer(dev) {
    if (!this._choose || !dev) return null;
    const ver = this._choose.versionId || "base";
    if (ver === "base") return dev.base;
    return (dev.versions && dev.versions[ver]) ? dev.versions[ver] : null;
  },

  _templateCategoryError(type, category) {
    return templateCategoryError(type, category);
  },

  _chooseAllowedType() {
    const sec = this._choose ? this._choose.section : "";
    return SECTION_TO_TYPE[sec] || "";
  },

  _templateMatchesSection(tpl, allowedType) {
    if (!allowedType) return true;
    const t = (tpl && tpl.type) || "";
    if (t === allowedType) return true;
    if (allowedType === "sensor" && (t === "meter" || t === "sensor")) return true;
    return false;
  },

  _templateUsedInDevices(tplKey, excludeDevKey) {
    if (!this.manifest) return [];
    const out = new Set();
    for (const [devKey, dev] of Object.entries(this.manifest)) {
      if (devKey.startsWith("_") || !dev || typeof dev !== "object") continue;
      if (devKey === excludeDevKey) continue;
      const containers = [dev.base, ...Object.values(dev.versions || {})];
      let found = false;
      for (const c of containers) {
        if (!c || typeof c !== "object") continue;
        for (const list of Object.values(c)) {
          if (Array.isArray(list) && list.includes(tplKey)) { found = true; break; }
        }
        if (found) break;
      }
      if (found) out.add(devKey);
    }
    return Array.from(out).sort();
  },

  _renderChooseTemplateRows() {
    if (!this._choose || !this.manifest) return "";
    const { devKey, section, search } = this._choose;
    const dev = this.manifest[devKey];
    if (!dev) return "";

    const container = this._chooseTargetContainer(dev);
    const existing = new Set(((container && container[section]) || []).filter(x => typeof x === "string"));

    const templates = this.manifest._templates || {};
    const q = (search || "").toLowerCase();
    const allowedType = this._chooseAllowedType();
    const rows = [];

    for (const tplKey of Object.keys(templates).sort()) {
      const tpl = templates[tplKey] || {};
      if (!this._templateMatchesSection(tpl, allowedType)) continue;

      const label = tpl.name || tpl.name_key || tplKey;
      const sig = tpl.signal || "";
      const type = tpl.type || "";
      const isUsed = existing.has(tplKey);
      const hay = `${tplKey} ${label} ${sig} ${type}`.toLowerCase();
      if (q && !hay.includes(q)) continue;

      const catBadge = tpl.category ? ` · ${esc(tpl.category)}` : "";
      const usedIn = this._templateUsedInDevices(tplKey, devKey);
      const usedInHtml = usedIn.length
        ? `<span class="hint" style="margin-left:6px;">используется в: ${esc(usedIn.slice(0, 3).join(", "))}${usedIn.length > 3 ? ", …" : ""}</span>`
        : "";
      rows.push(`
        <div class="pick-row" data-tpl-key="${esc(tplKey)}" ${isUsed ? 'style="opacity:.55;cursor:default;"' : ""}>
          <span class="name">${esc(label)}</span>
          <span class="sig">${esc(tplKey)} · ${esc(sig)}</span>
          <span class="type badge">${esc(type)}${catBadge}</span>
          ${usedInHtml}
          ${isUsed
            ? `<span class="badge">уже в секции</span>`
            : `<button class="small primary" onclick="event.stopPropagation(); this.getRootNode().host._confirmChooseTemplate('${esc(tplKey)}')">Добавить</button>`
          }
        </div>
      `);
    }

    return rows.length
      ? rows.join("")
      : `<div class="hint" style="padding:8px;">Нет подходящих шаблонов${allowedType ? ` (тип: ${esc(allowedType)})` : ""}.</div>`;
  },

  renderChooseTemplatePage() {
    if (!this._choose || !this.manifest) return "";
    const { devKey, versionId, section, forDevice } = this._choose;
    const dev = this.manifest[devKey];
    const allowedType = this._chooseAllowedType();

    let targetHtml = "";
    if (forDevice && dev) {
      const versions = ["base", ...Object.keys(dev.versions || {})];
      targetHtml = `
        <div class="meta-block">
          <div class="meta-title">Куда добавить</div>
          <div class="field"><label>секция</label>
            ${renderSelect(SECTIONS, section || "sensors", `this.getRootNode().host._chooseSetSection(this.value); this.getRootNode().host.renderContent()`)}
          </div>
          <div class="field"><label>версия</label>
            ${renderSelect(versions, versionId || "base", `this.getRootNode().host._chooseSetVersion(this.value); this.getRootNode().host.renderContent()`)}
          </div>
        </div>
      `;
    }

    const targetLabel = (versionId || "base") === "base" ? "base" : `версия ${versionId}`;
    const typeHint = allowedType
      ? `<div class="hint" style="margin-bottom:8px;">Показаны только шаблоны типа <b>${esc(allowedType)}</b> (для секции <b>${esc(section)}</b>).</div>`
      : "";

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Выбор шаблона → ${esc(section)}</span>
        </div>
        ${targetHtml}
        <div class="hint" style="margin-bottom:8px;">Устройство: <b>${esc(devKey)}</b> · цель: ${esc(targetLabel)}</div>
        ${typeHint}
        <input class="search-input" type="text" placeholder="Поиск по ключу / signal / типу..."
          oninput="this.getRootNode().host._chooseTemplateSearchInput(this.value)">
        <div id="choose-template-list" class="list-scroll">
          ${this._renderChooseTemplateRows()}
        </div>
      </div>
    `;
  },

  _confirmChooseTemplate(tplKey) {
    if (!this._choose || !this.manifest) return;
    const { devKey, section } = this._choose;
    const dev = this.manifest[devKey];
    if (!dev) return;

    const container = this._chooseTargetContainer(dev);
    if (!container) {
      alert("Версия не найдена — выберите другую цель добавления.");
      return;
    }

    const tpl = this.manifest._templates[tplKey] || {};
    const catErr = this._templateCategoryError(tpl.type, tpl.category);
    if (catErr) { alert(catErr); return; }

    if (!container[section]) container[section] = [];
    const dup = container[section].some(x => {
      if (typeof x === "string") return x === tplKey;
      return x && x.signal === tpl.signal;
    });
    if (dup) { alert("Этот сигнал уже есть в секции."); return; }

    container[section].push(tplKey);
    this.markDirty();
    const targetDevice = this.currentDevice || devKey;
    this._choose = null;
    this.currentView = null;
    this.openDevice(targetDevice);
  },

  renderChoosePhotoPage() {
    const devKey = this._choose ? this._choose.devKey : "";
    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.cancelView()">← Назад</button>
          <span class="page-title">Фото устройства «${esc(devKey)}»</span>
          <button class="small primary" onclick="this.getRootNode().host._uploadPhotoAndRefresh()">Загрузить фото</button>
        </div>
        <div id="photo-grid" class="photo-grid">
          <div class="hint">Загрузка списка...</div>
        </div>
      </div>
    `;
  },

  async _bindChoosePhotoPage() {
    const files = await this._photoFiles();
    this._photoFilesCache = files;
    const grid = this.shadowRoot.getElementById("photo-grid");
    if (!grid) return;
    grid.innerHTML = this._renderPhotoCards(files);
  },

  _renderPhotoCards(files) {
    if (!files || files.length === 0) {
      return `<div class="hint" style="padding:8px;">Фото ещё нет. Нажмите «Загрузить фото».</div>`;
    }
    return files.map(f => `
      <div class="photo-card">
        <img src="${esc(f.path)}" alt="${esc(f.name)}"
          onclick="this.getRootNode().host._confirmChoosePhoto('${esc(f.name)}')">
        <div class="ph-name">${esc(f.name)}</div>
        <div class="ph-actions">
          <button class="small primary" onclick="this.getRootNode().host._confirmChoosePhoto('${esc(f.name)}')">Выбрать</button>
          <button class="small danger" onclick="this.getRootNode().host._deletePhotoAndRefresh('${esc(f.name)}')">✕</button>
        </div>
      </div>
    `).join("");
  },

  _confirmChoosePhoto(fileName) {
    if (!this._choose) return;
    const devKey = this._choose.devKey;
    const path = `/local/ujin/${fileName}`;
    this.updateField(devKey, "photo", path);
    this._choose = null;
    this.currentView = null;
    this.openDevice(devKey);
  },

  async _deletePhotoAndRefresh(fileName) {
    if (!confirm(`Удалить файл "${fileName}" из /local/ujin/?`)) return;
    const ok = await this._deletePhotoFile(fileName);
    if (ok) {
      const files = await this._photoFiles();
      this._photoFilesCache = files;
      const grid = this.shadowRoot.getElementById("photo-grid");
      if (grid) grid.innerHTML = this._renderPhotoCards(files);
    }
  },

  _uploadPhotoAndRefresh() {
    if (!this._choose) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || "");
        const base64 = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
        try {
          const res = await this._hass.callApi("POST", "ujin/photos", {
            name: file.name,
            content: base64,
          });
          if (res && res.path) {
            const files = await this._photoFiles();
            this._photoFilesCache = files;
            const grid = this.shadowRoot.getElementById("photo-grid");
            if (grid) grid.innerHTML = this._renderPhotoCards(files);
          }
        } catch (e) {
          alert("Ошибка загрузки фото: " + (e.message || e));
        }
      };
      reader.onerror = () => alert("Не удалось прочитать файл.");
      reader.readAsDataURL(file);
    };
    input.click();
  },
};