// ui/views_device.js
import { renderDevicePreview } from "./device_preview.js";
import { esc } from "./helpers.js";

function _normModel(s) {
  return String(s || "").toLowerCase().replace(/[-]/g, "_").trim();
}

export const deviceViews = {
  _deviceMenuToggle(devKey) {
    const root = this.shadowRoot;
    if (!root) return;
    const menu = root.querySelector(`#dev-menu-${CSS.escape(devKey)}`);
    if (!menu) return;
    menu.style.display = menu.style.display === "none" ? "block" : "none";
  },

  _deviceMenuCloseAll() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll(".dev-menu").forEach((m) => {
      m.style.display = "none";
    });
  },

  _deviceMenuAction(devKey, action) {
    this._deviceMenuCloseAll();
    if (action === "export") this.exportCurrentDevice(devKey);
    else if (action === "import") this.openDeviceImport();
    else if (action === "delete") this.deleteDevice(devKey);
  },

  _inboxCacheList: null,
  _inboxCacheFiles: null,

  async _ensureInboxCache(force = false) {
    if (!force && this._inboxCacheList && this._inboxCacheFiles) return;
    try {
      const res = await this._hass.callApi("GET", "ujin/inbox");
      const files = (res && res.files) || [];
      this._inboxCacheList = files;
      const map = new Map();
      await Promise.all(files.map(async (f) => {
        try {
          const r = await this._hass.callApi("GET", `ujin/inbox?name=${encodeURIComponent(f.name)}`);
          if (r && r.content && typeof r.content === "object") {
            map.set(f.name, r.content);
          }
        } catch (e) {
          // ignore
        }
      }));
      this._inboxCacheFiles = map;
    } catch (e) {
      console.warn("Не удалось загрузить инбокс:", e);
      this._inboxCacheList = [];
      this._inboxCacheFiles = new Map();
    }
  },

  async _refreshInboxCache() {
    await this._ensureInboxCache(true);
    if (this.currentDevice) this.renderContent();
  },

  _inboxMatchDevices(inboxDoc, devKey, dev) {
    if (!inboxDoc || typeof inboxDoc !== "object") return false;
    const devModels = new Set();
    if (dev.model) devModels.add(_normModel(dev.model));
    devModels.add(_normModel(devKey));

    const inboxModel = _normModel(inboxDoc.model);
    if (inboxModel && devModels.has(inboxModel)) return true;

    const m = inboxDoc.m != null ? String(inboxDoc.m) : null;
    if (m && this.manifest && this.manifest._modules) {
      const modModel = this.manifest._modules[m];
      if (modModel && devModels.has(_normModel(modModel))) return true;
    }
    return false;
  },

  _inboxDataForDevice(devKey, dev) {
    const files = this._inboxCacheFiles;
    if (!files || files.size === 0) return {};
    const matches = [];
    for (const [name, doc] of files.entries()) {
      if (this._inboxMatchDevices(doc, devKey, dev)) {
        matches.push({ name, doc });
      }
    }
    if (matches.length === 0) return {};
    matches.sort((a, b) => {
      const ta = Date.parse(a.doc.last_seen || a.doc.first_seen || 0) || 0;
      const tb = Date.parse(b.doc.last_seen || b.doc.first_seen || 0) || 0;
      return tb - ta;
    });
    const merged = {};
    for (const { doc } of matches) {
      const data = doc.data;
      if (data && typeof data === "object") {
        for (const [k, v] of Object.entries(data)) {
          if (!(k in merged)) merged[k] = v;
        }
      }
    }
    return merged;
  },

  renderDevicePage(devKey) {
    const dev = this.manifest[devKey];
    const name = dev.device_name || devKey;

    const isChild = typeof this._isChildDevice === "function" ? this._isChildDevice(devKey, dev) : false;

    const modules = Object.keys(this.manifest._modules || {})
      .filter(id => this.manifest._modules[id] === devKey);

    const modulesChips = modules.length
      ? modules.map(id => `<span class="chip">ID ${id}</span>`).join("")
      : `<span class="hint">нет привязанных модулей</span>`;

    const showModulesRow = isChild || modules.length > 0;

    const previewHtml = renderDevicePreview(this, devKey, dev);

    const menuId = `dev-menu-${devKey}`;

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="ui-filter-btn" onclick="this.getRootNode().host.closeDevice()">← Назад</button>
          <span class="page-title">${esc(name)}</span>
          <button class="ui-filter-btn primary" onclick="this.getRootNode().host.openAddEntityMenu('${esc(devKey)}')">добавить сущность</button>
          <div style="position:relative; display:inline-block;">
            <button class="ui-filter-btn" title="Ещё действия"
              onclick="event.stopPropagation(); this.getRootNode().host._deviceMenuToggle('${esc(devKey)}')">⋯</button>
            <div class="dev-menu" id="${esc(menuId)}" style="display:none; position:absolute; right:0; top:100%; margin-top:4px; background:#fff; border:1px solid #d7dde3; border-radius:8px; box-shadow:0 6px 20px rgba(16,35,60,.15); min-width:190px; z-index:20; padding:4px;">
              <button class="small" style="width:100%; justify-content:flex-start; border:none;"
                onclick="this.getRootNode().host._deviceMenuAction('${esc(devKey)}','export')">выгрузить это устройство</button>
              <button class="small" style="width:100%; justify-content:flex-start; border:none;"
                onclick="this.getRootNode().host._deviceMenuAction('${esc(devKey)}','import')">загрузить из файла</button>
              <button class="small danger" style="width:100%; justify-content:flex-start; border:none; margin-top:2px;"
                onclick="this.getRootNode().host._deviceMenuAction('${esc(devKey)}','delete')">✕ Удалить устройство</button>
            </div>
          </div>
        </div>

        <div class="device-page-top">
          <div style="display:flex; flex-direction:column; gap:8px; width:280px;">
            <div class="device-photo" id="dev-photo">
              <ha-icon class="ph-icon" icon="mdi:devices"></ha-icon>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="small" onclick="this.getRootNode().host.openChoosePhoto('${esc(devKey)}')">📷 Выбрать фото</button>
              ${dev.photo ? `<button class="small danger" onclick="this.getRootNode().host.clearDevicePhoto('${esc(devKey)}')">✕ Убрать</button>` : ""}
            </div>
            <div class="field" style="margin:0;">
              <label style="width:auto; margin-right:4px;">photo:</label>
              <input type="text" value="${esc(dev.photo || "")}" placeholder="/local/ujin/model.png"
                onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'photo', this.value.trim())"
                style="flex:1; min-width:0;">
            </div>
          </div>

          <div class="device-info">
            <div class="meta-block">
              <div class="meta-title">Модель и производитель</div>
              <div class="row"><label>Имя устройства:</label>
                <input type="text" value="${esc(dev.device_name || "")}" oninput="this.getRootNode().host.updateName('${esc(devKey)}', this.value)">
              </div>
              <div class="row"><label>manufacturer:</label>
                <input type="text" value="${esc(dev.manufacturer || "")}" onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'manufacturer', this.value)">
              </div>
              <div class="row"><label>model:</label>
                <input type="text" value="${esc(dev.model || "")}" onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'model', this.value)">
              </div>
              ${showModulesRow ? `
                <div class="row"><label>Модули:</label>
                  <div class="modules-chips">${modulesChips}</div>
                </div>
              ` : ""}
            </div>
          </div>
        </div>

        <div style="margin-top:10px;">
          <div style="display:flex; align-items:center; gap:8px; margin:8px 0;">
            <h3 style="font-size:14px;margin:0;color:#1a6fd4;">Предпросмотр в Home Assistant</h3>
            <button class="ui-filter-btn" title="Перечитать инбокс" onclick="this.getRootNode().host._refreshInboxCache()">обновить значения</button>
          </div>
          ${previewHtml}
        </div>
      </div>
    `;
  },

  _bindDevicePage(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const photoEl = this.shadowRoot.getElementById("dev-photo");
    if (photoEl) {
      if (dev.photo) {
        const img = new Image();
        img.onload = () => { photoEl.innerHTML = ""; photoEl.appendChild(img); };
        img.onerror = () => this._autoPhoto(devKey);
        img.src = dev.photo;
      } else {
        this._autoPhoto(devKey);
      }
    }
    const root = this.shadowRoot;
    if (root && !this._devMenuDocBound) {
      this._devMenuDocBound = true;
      root.addEventListener("click", (e) => {
        if (!e.target.closest(".dev-menu") && !e.target.closest("button[title='Ещё действия']")) {
          this._deviceMenuCloseAll();
        }
      });
    }
    if (!this._inboxCacheFiles) {
      this._ensureInboxCache().then(() => {
        if (this.currentDevice === devKey) this.renderContent();
      });
    }
  },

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
  },
};