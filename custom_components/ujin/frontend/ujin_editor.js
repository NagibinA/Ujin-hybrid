// ujin_editor.js
import { renderDeviceCard } from "./render.js";

class UjinEditorPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._rendered = false;
    this.manifest = null;
    this.translations = {};
    this.openSections = new Set();
    this.openItems = new Set();
    this.openVersions = new Set();
  }

  set hass(hass) {
    this._hass = hass;
    this._maybeRender();
  }

  set narrow(narrow) {
    this._narrow = narrow;
  }

  connectedCallback() {
    this._maybeRender();
  }

  _maybeRender() {
    if (!this._hass || !this.shadowRoot || this._rendered) return;
    this._rendered = true;
    this._render();
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; margin: 0; font: 14px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f4f6f8; color: #1c2733; min-height: 100vh; }
        * { box-sizing: border-box; }
        header { background: #10233c; color: #fff; padding: 10px 16px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; position: sticky; top: 0; z-index: 10; }
        button { font: inherit; padding: 5px 10px; border: 1px solid #d7dde3; border-radius: 6px; background: #fff; cursor: pointer; color: #1c2733; }
        button:hover { border-color: #1a6fd4; color: #1a6fd4; }
        button.primary { background: #1a6fd4; border-color: #1a6fd4; color: #fff; }
        #wrap { max-width: 1100px; margin: 14px auto; padding: 0 12px; }
        .card { background: #fff; border: 1px solid #d7dde3; border-radius: 10px; margin-bottom: 14px; overflow: hidden; }
        .dev-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #eef2f6; border-bottom: 1px solid #d7dde3; }
        .dev-body { padding: 10px 12px; }
        .row { display: flex; gap: 10px; margin-bottom: 10px; align-items: center; }
        .row label { font-weight: bold; min-width: 120px; }
        .row input { flex: 1; padding: 6px; border: 1px solid #d7dde3; border-radius: 6px; font: inherit; }
        .ok { color: #2e7d32; } .err { color: #c0392b; } .warn { color: #b7791f; }
        .key { color: #5c6b7a; font-size: 12px; background: #e2e8f0; padding: 2px 6px; border-radius: 4px; margin-left: auto; }
        .sec { border: 1px solid #d7dde3; border-radius: 8px; margin-bottom: 8px; }
        .sec-head { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: #f7f9fb; cursor: pointer; user-select: none; }
        .sec-head:hover { background: #eef2f6; }
        .sec-head .cnt { color: #5c6b7a; font-size: 12px; }
        .sec-body { padding: 8px 10px; border-top: 1px solid #d7dde3; display: none; }
        .sec-body.open { display: block; }
        .item { border-left: 2px solid #d7dde3; padding-left: 10px; margin-bottom: 4px; }
        .item-head { display: flex; align-items: center; gap: 8px; padding: 4px 8px; background: #fafbfc; cursor: pointer; border-radius: 4px; }
        .item-head:hover { background: #f0f4f8; }
        .item-head .sig { font-weight: bold; font-size: 13px; }
        .item-body { padding: 8px; display: none; }
        .item-body.open { display: block; }
        .field { display: flex; gap: 8px; margin-bottom: 6px; align-items: center; }
        .field label { width: 100px; font-size: 12px; color: #5c6b7a; }
        .field input { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 13px; }
        .field textarea { flex: 1; padding: 4px; border: 1px solid #d7dde3; border-radius: 4px; font-size: 12px; font-family: monospace; }
      </style>
      <header>
        <b>UJIN Manifest Editor</b>
        <button id="load" class="primary">📥 Загрузить</button>
        <button id="save" class="primary">💾 Сохранить</button>
      </header>
      <div id="wrap">
        <div id="status" class="hint" style="margin-bottom: 10px;">Готов к работе.</div>
        <div id="devices"></div>
      </div>
    `;
    this.shadowRoot.getElementById("load").addEventListener("click", () => this.loadManifest());
    this.shadowRoot.getElementById("save").addEventListener("click", () => this.saveManifest());
  }

  async loadManifest() {
    const status = this.shadowRoot.getElementById("status");
    status.textContent = "Загрузка манифеста и переводов...";
    status.className = "hint ok";
    try {
      const data = await this._hass.callApi("GET", "ujin/manifest");
      this.manifest = data;
      
      if (Object.keys(this.translations).length === 0) {
        try {
          this.translations = await this._hass.callApi("GET", "ujin/translations");
        } catch (e) {
          console.warn("Не удалось загрузить переводы:", e);
        }
      }

      status.textContent = "Манифест успешно загружен.";
      this.renderDevices();
    } catch (err) {
      status.textContent = "Ошибка загрузки: " + (err.message || err);
      status.className = "hint err";
    }
  }

  async saveManifest() {
    const status = this.shadowRoot.getElementById("status");
    if (!this.manifest) {
      status.textContent = "Нет данных для сохранения.";
      status.className = "hint err";
      return;
    }
    status.textContent = "Сохранение...";
    try {
      const res = await this._hass.callApi("POST", "ujin/manifest", this.manifest);
      status.textContent = res.unchanged ? "Манифест не изменился." : "Манифест сохранен!";
      status.className = "hint ok";
    } catch (err) {
      status.textContent = "Ошибка сохранения: " + (err.message || err);
      status.className = "hint err";
    }
  }

  renderDevices() {
    const devicesDiv = this.shadowRoot.getElementById("devices");
    if (!this.manifest) { devicesDiv.innerHTML = ""; return; }
    const keys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    let html = "";
    for (const key of keys) {
      html += renderDeviceCard(this, key, this.manifest[key]);
    }
    devicesDiv.innerHTML = html;
  }

  toggleSection(secId) {
    if (this.openSections.has(secId)) this.openSections.delete(secId);
    else this.openSections.add(secId);
    this.renderDevices();
  }

  toggleItem(itemId) {
    if (this.openItems.has(itemId)) this.openItems.delete(itemId);
    else this.openItems.add(itemId);
    this.renderDevices();
  }

  toggleVersion(devKey, vid) {
    const key = `${devKey}_${vid}`;
    if (this.openVersions.has(key)) this.openVersions.delete(key);
    else this.openVersions.add(key);
    this.renderDevices();
  }

  updateName(key, value) {
    if (this.manifest && this.manifest[key]) {
      this.manifest[key].device_name = value;
      this.markDirty();
    }
  }

  updateItem(devKey, containerType, versionId, section, index, field, value) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const container = containerType === "base" ? dev.base : dev.versions[versionId];
    if (!container || !container[section]) return;
    const item = container[section][index];
    if (item) {
      item[field] = value;
      this.markDirty();
    }
  }

  updateItemJson(devKey, containerType, versionId, section, index, field, jsonString) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const container = containerType === "base" ? dev.base : dev.versions[versionId];
    if (!container || !container[section]) return;
    const item = container[section][index];
    if (item) {
      try {
        item[field] = JSON.parse(jsonString);
        this.markDirty();
      } catch (e) {
        alert("Ошибка в JSON: " + e.message);
      }
    }
  }

  moveItem(devKey, fromType, fromVid, section, index, targetValue) {
    if (!targetValue) return;
    const dev = this.manifest[devKey];
    if (!dev) return;

    const fromContainer = fromType === "base" ? dev.base : dev.versions[fromVid];
    if (!fromContainer || !fromContainer[section]) return;
    const item = fromContainer[section][index];
    if (!item) return;

    let toContainer;
    let targetLabel;
    if (targetValue === "base") {
      toContainer = dev.base;
      targetLabel = "base";
    } else if (targetValue.startsWith("ver:")) {
      const toVid = targetValue.slice(4);
      if (!dev.versions[toVid]) return;
      toContainer = dev.versions[toVid];
      targetLabel = `версию ${toVid}`;
    } else {
      return;
    }

    fromContainer[section].splice(index, 1);

    if (!toContainer[section]) toContainer[section] = [];
    
    const duplicate = toContainer[section].some(x => x.signal === item.signal);
    if (duplicate) {
      alert(`Элемент с signal="${item.signal}" уже есть в ${targetLabel}`);
      fromContainer[section].push(item);
      return;
    }

    toContainer[section].push(item);
    this.markDirty();
    this.renderDevices();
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
        const status = this.shadowRoot.getElementById("status");
        status.textContent = "Перевод сохранен. Перезагрузите HA для применения.";
        status.className = "hint warn";
      })
      .catch(err => alert("Ошибка сохранения перевода: " + err.message));
  }

  markDirty() {
    const status = this.shadowRoot.getElementById("status");
    status.textContent = "Есть несохраненные изменения.";
    status.className = "hint warn";
  }
}

customElements.define("ujin-editor-panel", UjinEditorPanel);