// ujin_editor.js
import { renderDeviceCard } from "./render.js";
import { renderTemplates } from "./ui/templates.js";
import { renderModules } from "./ui/modules.js";
import { renderBase, renderVersions } from "./ui/containers.js";

class UjinEditorPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._rendered = false;
    this._autoLoaded = false;
    this.manifest = null;
    this.translations = {};
    this.openSections = new Set();
    this.openItems = new Set();
    this.openVersions = new Set();
    this.openTemplates = new Set();
    this.collapsedDevices = new Set();
    this.templatesCollapsed = false;
    this.modulesCollapsed = false;
    this.devicesCollapsed = false;
    this.currentDevice = null;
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
    if (this._hass && !this._autoLoaded) {
      this._autoLoaded = true;
      this.loadManifest();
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
        #wrap { max-width: 1100px; margin: 14px auto; padding: 0 12px; }
        .card { background: #fff; border: 1px solid #d7dde3; border-radius: 10px; margin-bottom: 14px; overflow: hidden; }
        .dev-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #eef2f6; border-bottom: 1px solid #d7dde3; cursor: pointer; user-select: none; }
        .dev-head:hover { background: #e4eaf1; }
        .dev-head .actions { margin-left: auto; display: flex; gap: 6px; align-items: center; }
        .dev-head .key { margin-left: 0; }
        .dev-body { padding: 10px 12px; }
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
        .block-title { display: flex; align-items: center; gap: 10px; margin: 18px 0 10px; color: #5c6b7a; font-weight: bold; font-size: 14px; }
        .block-title::before, .block-title::after { content: ""; flex: 1; height: 2px; background: #c9d6e3; }
        .block-title:first-child { margin-top: 0; }
        .templates-block { background: #fdfaf0; border: 2px solid #e6c96a; border-radius: 12px; padding: 10px; margin-bottom: 18px; }
        .templates-block .card { margin-bottom: 8px; }
        .modules-block { background: #eef7ff; border: 2px solid #9cc7f0; border-radius: 12px; padding: 10px; margin-bottom: 18px; }
        .modules-block .card { margin-bottom: 8px; }
        .devices-block { background: #f4f7fb; border: 2px solid #b7c9dc; border-radius: 12px; padding: 10px; margin-bottom: 18px; }
        .devices-block .card { margin-bottom: 10px; }
        .devices-block .card:last-child { margin-bottom: 0; }
        .meta-block { border: 1px dashed #c9d6e3; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; background: #fbfcfe; }
        .meta-title { font-size: 12px; font-weight: bold; color: #1a6fd4; margin-bottom: 6px; }
        .mod-row { display: flex; align-items: center; gap: 8px; padding: 4px 8px; background: #fafbfc; border-radius: 4px; margin-bottom: 4px; }
        .mod-id { font-weight: bold; font-family: monospace; min-width: 60px; }
        .mod-row select, .mod-row input { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font: inherit; font-size: 13px; }
        .kv-row { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
        .kv-row input { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 13px; }
        .kv-row input.kv-key { max-width: 160px; font-family: monospace; }
        .kv-row input.kv-val { flex: 2; }
        .dev-icon { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; }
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
      </style>
      <header>
        <span id="status" class="status-dot ok" title="Готов к работе">✓</span>
        <button id="add-device" class="primary">🔌 Добавить устройство</button>
        <span class="spacer"></span>
        <button id="save" class="primary">💾 Сохранить</button>
      </header>
      <div id="wrap">
        <div id="content"></div>
      </div>
    `;
    this.shadowRoot.getElementById("save").addEventListener("click", () => this.saveManifest());
    this.shadowRoot.getElementById("add-device").addEventListener("click", () => this.addDevice());
    this.renderContent();
  }

  renderContent() {
    const div = this.shadowRoot.getElementById("content");
    if (!div) return;

    if (this.currentDevice && this.manifest && this.manifest[this.currentDevice]) {
      div.innerHTML = this.renderDevicePage(this.currentDevice);
      this._bindDevicePage(this.currentDevice);
      return;
    }

    div.innerHTML = `
      <div class="block-title">Шаблоны</div>
      <div id="templates" class="templates-block"></div>

      <div class="block-title">Модули</div>
      <div id="modules" class="modules-block"></div>

      <div class="block-title">Устройства</div>
      <div id="devices" class="devices-block"></div>
    `;
    this.renderTemplates();
    this.renderModules();
    this.renderDevices();
  }

  renderTemplates() {
    const div = this.shadowRoot.getElementById("templates");
    if (!div) return;
    div.innerHTML = renderTemplates(this);
  }

  renderModules() {
    const div = this.shadowRoot.getElementById("modules");
    if (!div) return;
    div.innerHTML = renderModules(this);
  }

  renderDevices() {
    const devicesDiv = this.shadowRoot.getElementById("devices");
    if (!devicesDiv || !this.manifest) return;

    const keys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    const collapsed = this.devicesCollapsed;

    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleDevicesCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>Устройства</b>
        <span class="key">${keys.length}</span>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.addDevice()">+ устройство</button>
      </div>
    `;

    if (collapsed) {
      devicesDiv.innerHTML = `<div class="card">${head}</div>`;
      return;
    }

    let html = `<div class="card">${head}<div class="dev-body">`;
    if (keys.length === 0) {
      html += `<div class="hint">Устройств нет.</div>`;
    } else {
      for (const key of keys) {
        html += renderDeviceCard(this, key, this.manifest[key]);
      }
    }
    html += `</div></div>`;
    devicesDiv.innerHTML = html;

    devicesDiv.querySelectorAll(".dev-head[data-dev-key]").forEach(el => {
      el.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        ev.stopPropagation();
        this.toggleDevice(el.getAttribute("data-dev-key"));
      });
    });
  }

  renderDevicePage(devKey) {
    const dev = this.manifest[devKey];
    const icon = dev.icon || "mdi:devices";
    const name = dev.device_name || devKey;

    const modules = Object.keys(this.manifest._modules || {})
      .filter(id => this.manifest._modules[id] === devKey);

    const modulesChips = modules.length
      ? modules.map(id => `<span class="chip">ID ${id}</span>`).join("")
      : `<span class="hint">нет привязанных модулей</span>`;

    const baseHtml = renderBase(this, devKey, dev);
    const versionsHtml = renderVersions(this, devKey, dev);

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.closeDevice()">← Назад</button>
          <span class="page-title">${name}</span>
          <button class="small danger" onclick="this.getRootNode().host.deleteDevice('${devKey}')">✕ Удалить</button>
        </div>

        <div class="device-page-top">
          <div style="display:flex; flex-direction:column; gap:8px; width:280px;">
            <div class="device-photo" id="dev-photo">
              <ha-icon class="ph-icon" icon="${icon}"></ha-icon>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="small" onclick="this.getRootNode().host.pickDevicePhoto('${devKey}')">📷 Выбрать фото</button>
              ${dev.photo ? `<button class="small danger" onclick="this.getRootNode().host.clearDevicePhoto('${devKey}')">✕ Убрать</button>` : ""}
            </div>
            <div class="field" style="margin:0;">
              <label style="width:auto; margin-right:4px;">photo:</label>
              <input type="text" value="${dev.photo || ""}" placeholder="/local/ujin/model.png"
                onchange="this.getRootNode().host.updateField('${devKey}', 'photo', this.value.trim())"
                style="flex:1; min-width:0;">
            </div>
          </div>

          <div class="device-info">
            <div class="meta-block">
              <div class="meta-title">Модель и производитель</div>
              <div class="row"><label>Имя устройства:</label>
                <input type="text" value="${dev.device_name || ""}" oninput="this.getRootNode().host.updateName('${devKey}', this.value)">
              </div>
              <div class="row"><label>manufacturer:</label>
                <input type="text" value="${dev.manufacturer || ""}" onchange="this.getRootNode().host.updateField('${devKey}', 'manufacturer', this.value)">
              </div>
              <div class="row"><label>model:</label>
                <input type="text" value="${dev.model || ""}" onchange="this.getRootNode().host.updateField('${devKey}', 'model', this.value)">
              </div>
              <div class="row"><label>icon:</label>
                <div style="flex:1; min-width:0;">
                  <ha-icon-picker value="${dev.icon || ""}"
                    onchange="this.getRootNode().host.updateField('${devKey}', 'icon', this.value)"></ha-icon-picker>
                </div>
              </div>
              <div class="row"><label>Модули:</label>
                <div class="modules-chips">${modulesChips}</div>
              </div>
            </div>
          </div>
        </div>

        <div style="margin-top:10px;">
          <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">BASE (общая часть)</h3>
          ${baseHtml}
        </div>

        <div style="margin-top:16px;">
          <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">VERSIONS (дельты)</h3>
          ${versionsHtml}
        </div>
      </div>
    `;
  }

  _photoCandidates(devKey) {
    const dev = this.manifest[devKey] || {};
    const rawModel = (dev.model || devKey).toString();
    const normModel = rawModel.replace(/[^a-z0-9_-]/gi, "_");
    const models = Array.from(new Set([rawModel, normModel].filter(Boolean)));
    const exts = ["png", "jpg", "jpeg", "webp", "gif"];
    const out = [];
    for (const m of models) {
      for (const ext of exts) out.push(`/local/ujin/${m}.${ext}`);
    }
    return out;
  }

  _bindDevicePage(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const photoEl = this.shadowRoot.getElementById("dev-photo");
    if (!photoEl) return;

    if (dev.photo) {
      const img = new Image();
      img.onload = () => {
        photoEl.innerHTML = "";
        photoEl.appendChild(img);
      };
      img.onerror = () => this._autoPhoto(devKey);
      img.src = dev.photo;
      return;
    }
    this._autoPhoto(devKey);
  }

  _autoPhoto(devKey) {
    const dev = this.manifest[devKey];
    const photoEl = this.shadowRoot.getElementById("dev-photo");
    if (!dev || !photoEl) return;

    const candidates = this._photoCandidates(devKey);
    let idx = 0;
    const tryLoad = () => {
      if (idx >= candidates.length) return;
      const url = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        photoEl.innerHTML = "";
        photoEl.appendChild(img);
        if (!dev.photo) dev.photo = url;
      };
      img.onerror = tryLoad;
      img.src = url;
    };
    tryLoad();
  }

  async _photoFiles() {
    try {
      const res = await this._hass.callApi("GET", "ujin/photos");
      return (res && res.files) || [];
    } catch (e) {
      console.warn("Не удалось получить список фото:", e);
      return [];
    }
  }

  async _deletePhotoFile(name) {
    try {
      await this._hass.callApi("DELETE", `ujin/photos?name=${encodeURIComponent(name)}`);
      const path = `/local/ujin/${name}`;
      let changed = false;
      for (const key of Object.keys(this.manifest)) {
        if (key.startsWith("_")) continue;
        const dev = this.manifest[key];
        if (dev && dev.photo === path) {
          delete dev.photo;
          changed = true;
        }
      }
      if (changed) this.markDirty();
      return true;
    } catch (e) {
      alert("Ошибка удаления фото: " + (e.message || e));
      return false;
    }
  }

  async pickDevicePhoto(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;

    const files = await this._photoFiles();
    const listLines = files.length ? files.map((f, i) => `${i + 1}. ${f.name}`).join("\n") : "(пусто)";

    const hint = [
      `Фото для "${devKey}".`,
      "",
      listLines,
      "",
      "Введите:",
      "  N        — выбрать фото №N",
      "  u N      — удалить файл №N из /local/ujin/",
      "  upload   — загрузить новое фото",
      "  clear    — убрать привязку photo у устройства",
      "",
      "Или оставьте пустым для отмены."
    ].join("\n");

    const answer = prompt(hint, files.length ? "1" : "upload");
    if (answer === null) return;
    const trimmed = answer.trim();
    if (!trimmed) return;

    const lower = trimmed.toLowerCase();
    if (lower === "upload") { this._uploadDevicePhoto(devKey); return; }
    if (lower === "clear") { this.clearDevicePhoto(devKey); return; }

    const delMatch = trimmed.match(/^u\s*(\d+)$/i);
    if (delMatch) {
      const idx = parseInt(delMatch[1], 10) - 1;
      if (isNaN(idx) || idx < 0 || idx >= files.length) { alert("Неверный номер."); return; }
      const file = files[idx];
      if (!confirm(`Удалить файл "${file.name}" из /local/ujin/?`)) return;
      const ok = await this._deletePhotoFile(file.name);
      if (ok) this.renderContent();
      return;
    }

    const idx = parseInt(trimmed, 10) - 1;
    if (isNaN(idx) || idx < 0 || idx >= files.length) {
      alert("Неверный номер. Доступно: N, u N, upload, clear.");
      return;
    }
    this.updateField(devKey, "photo", files[idx].path);
    this.renderContent();
  }

  _uploadDevicePhoto(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";

    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;

      const rawModel = (dev.model || devKey).toString();
      const normModel = rawModel.replace(/[^a-z0-9_-]/gi, "_");
      const ext = (file.name.split(".").pop() || "png").toLowerCase();
      const defaultName = `${normModel}.${ext}`;

      const name = prompt(
        `Имя файла для сохранения в /local/ujin/:\n\nРекомендуемое: ${defaultName}`,
        defaultName
      );
      if (name === null) return;
      const cleanName = name.trim();
      if (!cleanName) return;

      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || "");
        const base64 = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
        try {
          const res = await this._hass.callApi("POST", "ujin/photos", {
            name: cleanName,
            content: base64,
          });
          if (res && res.path) {
            this.updateField(devKey, "photo", res.path);
            this.renderContent();
          }
        } catch (e) {
          alert("Ошибка загрузки фото: " + (e.message || e));
        }
      };
      reader.onerror = () => alert("Не удалось прочитать файл.");
      reader.readAsDataURL(file);
    };

    input.click();
  }

  clearDevicePhoto(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    delete dev.photo;
    this.markDirty();
    this.renderContent();
  }

  openDevice(devKey) {
    this.currentDevice = devKey;
    this.renderContent();
  }

  closeDevice() {
    this.currentDevice = null;
    this.renderContent();
  }

  toggleDevicesCollapsed() {
    this.devicesCollapsed = !this.devicesCollapsed;
    this.renderDevices();
  }

  toggleDevice(devKey) {
    if (this.collapsedDevices.has(devKey)) this.collapsedDevices.delete(devKey);
    else this.collapsedDevices.add(devKey);
    this.renderDevices();
  }

  toggleTemplatesCollapsed() {
    this.templatesCollapsed = !this.templatesCollapsed;
    this.renderTemplates();
  }

  toggleModulesCollapsed() {
    this.modulesCollapsed = !this.modulesCollapsed;
    this.renderModules();
  }

  toggleSection(secId) {
    if (this.openSections.has(secId)) this.openSections.delete(secId);
    else this.openSections.add(secId);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  toggleItem(itemId) {
    if (this.openItems.has(itemId)) this.openItems.delete(itemId);
    else this.openItems.add(itemId);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  toggleVersion(devKey, vid) {
    const key = `${devKey}_${vid}`;
    if (this.openVersions.has(key)) this.openVersions.delete(key);
    else this.openVersions.add(key);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  toggleTemplate(tplKey) {
    if (this.openTemplates.has(tplKey)) this.openTemplates.delete(tplKey);
    else this.openTemplates.add(tplKey);
    this.renderTemplates();
  }

  updateName(key, value) {
    if (this.manifest && this.manifest[key]) {
      this.manifest[key].device_name = value;
      this.markDirty();
      const title = this.shadowRoot.querySelector(".page-title");
      if (title && this.currentDevice === key) title.textContent = value || key;
    }
  }

  updateField(devKey, field, value) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    if (value === "" && field !== "device_name") delete dev[field];
    else dev[field] = value;
    this.markDirty();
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
          console.warn("Не удалось загрузить переводы:", e);
        }
      }

      const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
      this.collapsedDevices = new Set(devKeys);
      this.templatesCollapsed = true;
      this.modulesCollapsed = true;
      this.devicesCollapsed = true;

      this._setStatus("✓", "ok");
      this.renderAll();
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка загрузки:", err);
    }
  }

  async saveManifest() {
    if (!this.manifest) { this._setStatus("✕", "err"); return; }
    this._setStatus("…", "loading");
    try {
      await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      this._setStatus("✓", "ok");
    } catch (err) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения:", err);
    }
  }

  renderAll() {
    if (this.currentDevice) this.renderContent();
    else {
      this.renderTemplates();
      this.renderModules();
      this.renderDevices();
    }
  }

  deleteDevice(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;

    const moduleRefs = Object.keys(this.manifest._modules || {})
      .filter(id => this.manifest._modules[id] === devKey);

    if (moduleRefs.length > 0) {
      const lines = moduleRefs.map(id => `  • _modules["${id}"] → ${devKey}`).join("\n");
      const ok = confirm(
        `Устройство "${devKey}" используется в _modules:\n${lines}\n\nУдалить устройство и эти ссылки в _modules?`
      );
      if (!ok) return;
      for (const id of moduleRefs) delete this.manifest._modules[id];
    } else {
      if (!confirm(`Удалить устройство "${devKey}"?`)) return;
    }

    delete this.manifest[devKey];
    this.collapsedDevices.delete(devKey);

    for (const s of Array.from(this.openSections)) {
      if (s.startsWith(devKey + "_")) this.openSections.delete(s);
    }
    for (const s of Array.from(this.openItems)) {
      if (s.startsWith(devKey + "_")) this.openItems.delete(s);
    }
    for (const s of Array.from(this.openVersions)) {
      if (s.startsWith(devKey + "_")) this.openVersions.delete(s);
    }

    if (this.currentDevice === devKey) this.currentDevice = null;
    this.markDirty();
    this.renderAll();
  }

  addModule() {
    const id = prompt("ID модуля (число, например 112):");
    if (!id) return;
    const cleanId = String(id).trim();
    if (!cleanId) return;
    if (this.manifest._modules[cleanId]) { alert(`Модуль "${cleanId}" уже существует.`); return; }

    const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    const list = devKeys.map((k, i) => `${i + 1}. ${k}`).join("\n");
    const answer = prompt(`Выберите устройство (номер) или введите ключ:\n${list}`, devKeys[0] || "");
    if (!answer) return;
    let devKey = answer.trim();
    if (/^\d+$/.test(devKey)) {
      const idx = parseInt(devKey, 10) - 1;
      if (idx >= 0 && idx < devKeys.length) devKey = devKeys[idx];
    }
    this.manifest._modules[cleanId] = devKey;
    this.markDirty();
    this.renderModules();
  }

  updateModule(id, devKey) {
    if (!this.manifest._modules) this.manifest._modules = {};
    if (devKey === "") { delete this.manifest._modules[id]; this.renderModules(); }
    else { this.manifest._modules[id] = devKey; }
    this.markDirty();
  }

  deleteModule(id) {
    if (!this.manifest._modules) return;
    if (!confirm(`Удалить модуль "${id}" → "${this.manifest._modules[id]}"?`)) return;
    delete this.manifest._modules[id];
    this.markDirty();
    this.renderModules();
  }

  addDevice() {
    const key = prompt("Ключ устройства (латиница, например my_device):");
    if (!key) return;
    const clean = key.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (!clean) return;
    if (this.manifest[clean]) { alert(`Устройство "${clean}" уже существует.`); return; }

    const name = prompt("Название устройства (device_name):", clean);
    if (name === null) return;
    const manufacturer = prompt("Производитель (manufacturer):", "Ujin");
    if (manufacturer === null) return;
    const model = prompt("Модель (model):", clean);
    if (model === null) return;

    this.manifest[clean] = {
      device_name: name.trim() || clean,
      manufacturer: manufacturer.trim() || "Ujin",
      model: model.trim() || clean,
      base: {
        switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
        lights: [], valves: [], climate: [], buttons: [], selects: [], texts: [],
        covers: [], unclear: []
      },
      versions: {}
    };
    this.markDirty();
    this.renderDevices();
  }

  updateTemplate(tplKey, field, value) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;
    if (value === "" && (field === "name" || field === "name_key" || field === "reason")) delete tpl[field];
    else tpl[field] = value;
    this.markDirty();
  }

  updateTemplateJson(tplKey, field, jsonString) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;
    try { tpl[field] = JSON.parse(jsonString); this.markDirty(); }
    catch (e) { alert("Ошибка в JSON: " + e.message); }
  }

  _getTargetObject(devKey, containerType, versionId, section, index, refName) {
    if (refName) return this.manifest._templates[refName] || null;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return null;
    const ref = container[section][index];
    return (ref && typeof ref === "object") ? ref : null;
  }

  updateOptionField(devKey, containerType, versionId, section, index, refName, optIndex, key, value) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!Array.isArray(obj.options)) obj.options = [];
    if (!obj.options[optIndex]) obj.options[optIndex] = {};
    const item = obj.options[optIndex];

    if (key === "value") {
      const trimmed = value.trim();
      const num = Number(trimmed);
      item.value = (trimmed !== "" && !isNaN(num)) ? num : value;
    } else {
      item[key] = value;
    }
    this.markDirty();
  }

  addOption(devKey, containerType, versionId, section, index, refName) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!Array.isArray(obj.options)) obj.options = [];
    obj.options.push({ value: 0, label: "" });
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  deleteOption(devKey, containerType, versionId, section, index, refName, optIndex) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj || !Array.isArray(obj.options)) return;
    obj.options.splice(optIndex, 1);
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  updateValueMapField(devKey, containerType, versionId, section, index, refName, oldKey, newKey, newVal) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!obj.value_map || typeof obj.value_map !== "object") obj.value_map = {};

    const finalKey = (newKey !== undefined && newKey !== null) ? String(newKey) : String(oldKey);
    if (oldKey !== undefined && oldKey !== null && String(oldKey) !== finalKey) {
      delete obj.value_map[oldKey];
    }
    obj.value_map[finalKey] = newVal !== undefined ? String(newVal) : "";
    this.markDirty();
  }

  addValueMapEntry(devKey, containerType, versionId, section, index, refName) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!obj.value_map || typeof obj.value_map !== "object") obj.value_map = {};
    let n = 1;
    while (obj.value_map[String(n)] !== undefined) n++;
    obj.value_map[String(n)] = "";
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  deleteValueMapEntry(devKey, containerType, versionId, section, index, refName, key) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj || !obj.value_map) return;
    delete obj.value_map[key];
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  addTemplate() {
    const key = prompt("Ключ нового шаблона (латиница, верхний регистр, например MY_SENSOR):");
    if (!key) return;
    const clean = key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!clean) return;
    if (this.manifest._templates[clean]) { alert(`Шаблон "${clean}" уже существует.`); return; }

    const type = prompt("Тип (sensor / binary_sensor / switch / light / valve / climate / button / select / number):", "sensor");
    if (!type) return;
    const signal = prompt("signal:", clean.toLowerCase());
    if (!signal) return;

    this.manifest._templates[clean] = { type: type.trim(), signal: signal.trim() };
    this.openTemplates.add(clean);
    this.markDirty();
    this.renderTemplates();
  }

  _templateUsage(tplKey) {
    const usage = [];
    if (!this.manifest) return usage;
    const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    for (const devKey of devKeys) {
      const dev = this.manifest[devKey];
      const containers = [["base", dev.base]];
      for (const vid of Object.keys(dev.versions || {})) {
        containers.push([`ver:${vid}`, dev.versions[vid]]);
      }
      for (const [label, container] of containers) {
        if (!container) continue;
        for (const sec of Object.keys(container)) {
          const list = container[sec];
          if (!Array.isArray(list)) continue;
          list.forEach((ref, idx) => {
            if (ref === tplKey) usage.push({ devKey, label, section: sec, index: idx });
          });
        }
      }
    }
    return usage;
  }

  deleteTemplate(tplKey) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;
    const usage = this._templateUsage(tplKey);
    if (usage.length > 0) {
      const lines = usage.map(u => `  • ${u.devKey} / ${u.label} / ${u.section}[${u.index}]`).join("\n");
      const ok = confirm(
        `Шаблон "${tplKey}" используется в ${usage.length} месте(ах):\n${lines}\n\nУдалить шаблон и все ссылки на него?`
      );
      if (!ok) return;
      for (const u of usage) {
        const dev = this.manifest[u.devKey];
        const container = u.label === "base" ? dev.base : dev.versions[u.label.slice(4)];
        container[u.section].splice(u.index, 1);
      }
    } else {
      if (!confirm(`Удалить шаблон "${tplKey}"?`)) return;
    }
    delete this.manifest._templates[tplKey];
    this.openTemplates.delete(tplKey);
    this.markDirty();
    this.renderAll();
  }

  _resolveContainer(devKey, containerType, versionId) {
    const dev = this.manifest[devKey];
    if (!dev) return null;
    return containerType === "base" ? dev.base : dev.versions[versionId];
  }

  updateItem(devKey, containerType, versionId, section, index, field, value) {
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;
    const ref = container[section][index];
    if (typeof ref === "string") this.updateTemplate(ref, field, value);
    else if (ref && typeof ref === "object") { ref[field] = value; this.markDirty(); }
  }

  updateItemJson(devKey, containerType, versionId, section, index, field, jsonString) {
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;
    const ref = container[section][index];
    if (typeof ref === "string") this.updateTemplateJson(ref, field, jsonString);
    else if (ref && typeof ref === "object") {
      try { ref[field] = JSON.parse(jsonString); this.markDirty(); }
      catch (e) { alert("Ошибка в JSON: " + e.message); }
    }
  }

  addRef(devKey, containerType, versionId, section) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container) return;

    const templates = this.manifest._templates || {};
    const allKeys = Object.keys(templates);
    if (allKeys.length === 0) { alert("Нет шаблонов. Сначала создайте шаблон в секции «Шаблоны»."); return; }

    const existing = new Set((container[section] || []).filter(x => typeof x === "string"));
    const available = allKeys.filter(k => !existing.has(k));
    if (available.length === 0) { alert("Все шаблоны уже добавлены в эту секцию."); return; }

    const list = available.map((k, i) => `${i + 1}. ${k} (${templates[k].signal || "—"})`).join("\n");
    const answer = prompt(`Выберите шаблон (номер) для секции "${section}":\n${list}`, "1");
    if (!answer) return;
    const idx = parseInt(answer, 10) - 1;
    if (isNaN(idx) || idx < 0 || idx >= available.length) { alert("Неверный номер."); return; }
    const tplKey = available[idx];

    if (!container[section]) container[section] = [];
    container[section].push(tplKey);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  deleteRef(devKey, containerType, versionId, section, index) {
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;
    const ref = container[section][index];
    if (ref === undefined) return;
    const label = typeof ref === "string" ? ref : (ref && ref.signal) || "—";
    if (!confirm(`Удалить "${label}" из ${section}? Сам шаблон останется.`)) return;
    container[section].splice(index, 1);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  moveItem(devKey, fromType, fromVid, section, index, targetValue) {
    if (!targetValue) return;
    const dev = this.manifest[devKey];
    if (!dev) return;
    const fromContainer = this._resolveContainer(devKey, fromType, fromVid);
    if (!fromContainer || !fromContainer[section]) return;
    const ref = fromContainer[section][index];
    if (ref === undefined) return;

    let toContainer;
    if (targetValue === "base") toContainer = dev.base;
    else if (targetValue.startsWith("ver:")) {
      const toVid = targetValue.slice(4);
      if (!dev.versions[toVid]) return;
      toContainer = dev.versions[toVid];
    } else return;

    fromContainer[section].splice(index, 1);
    if (!toContainer[section]) toContainer[section] = [];

    const refName = typeof ref === "string" ? ref : null;
    const refSignal = refName
      ? (this.manifest._templates[refName] && this.manifest._templates[refName].signal) || refName
      : (ref && ref.signal);

    const duplicate = toContainer[section].some(x => {
      if (typeof x === "string") {
        const t = this.manifest._templates[x];
        return (t && t.signal) === refSignal || x === refName;
      }
      return x && x.signal === refSignal;
    });
    if (duplicate) {
      alert(`Элемент с signal="${refSignal}" уже есть в целевой секции`);
      fromContainer[section].push(ref);
      return;
    }

    toContainer[section].push(ref);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  promoteItem(devKey, containerType, versionId, index, targetSection) {
    if (!targetSection) return;
    const dev = this.manifest[devKey];
    if (!dev) return;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container.unclear) return;

    const ref = container.unclear[index];
    if (ref === undefined) return;
    const refName = typeof ref === "string" ? ref : null;
    if (!refName) { alert("Можно повышать только строки-ссылки"); return; }

    const tpl = this.manifest._templates[refName];
    if (!tpl) return;

    if (!container[targetSection]) container[targetSection] = [];
    const dup = container[targetSection].some(x => {
      if (typeof x === "string") return x === refName;
      return x && x.signal === tpl.signal;
    });
    if (dup) { alert("В целевой секции уже есть этот сигнал"); return; }

    delete tpl.unclear;
    delete tpl.reason;
    container.unclear.splice(index, 1);
    container[targetSection].push(refName);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  demoteItem(devKey, containerType, versionId, section, index) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;

    const ref = container[section][index];
    if (typeof ref !== "string") { alert("Понижать можно только строки-ссылки"); return; }
    const tpl = this.manifest._templates[ref];
    if (!tpl) return;

    if (!container.unclear) container.unclear = [];
    if (container.unclear.some(x => x === ref)) { alert("Уже в unclear"); return; }

    const reason = prompt("Причина (reason) для unclear:", tpl.reason || "Не подтверждено.");
    if (reason === null) return;

    tpl.unclear = true;
    tpl.reason = reason;
    container[section].splice(index, 1);
    container.unclear.push(ref);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  }

  updateTranslation(domain, nameKey, newName) {
    if (!this.translations) this.translations = {};
    if (!this.translations.entity) this.translations.entity = {};
    if (!this.translations.entity[domain]) this.translations.entity[domain] = {};
    if (!this.translations.entity[domain][nameKey]) this.translations.entity[domain][nameKey] = {};
    this.translations.entity[domain][nameKey].name = newName;

    this._hass.callApi("POST", "ujin/translations", this.translations)
      .then(() => {
        this.markDirty();
        this._setStatus("✓", "ok");
      })
      .catch(err => {
        this._setStatus("✕", "err");
        console.error("Ошибка сохранения перевода:", err);
      });
  }

  markDirty() {
    this._setStatus("!", "warn");
  }
}

customElements.define("ujin-editor-panel", UjinEditorPanel);