// ui/views_list.js
import { renderDeviceCard } from "../render.js";
import { renderTemplates } from "./templates.js";
import { renderModules } from "./modules.js";
import { HELP_HTML } from "./help.js";
import { esc } from "./helpers.js";

export const listViews = {
  setTab(tab) {
    this.currentTab = tab;
    this.currentView = null;
    this.currentDevice = null;
    this._choose = null;
    this._draft = null;

    if (tab === "help") {
      this.currentView = "help";
    }
    if (tab === "import") {
      this.openImportInbox();
      return;
    }
    this.renderContent();
  },

  renderListPage() {
    const div = this.shadowRoot.getElementById("content");
    if (!div) return;

    const tab = this.currentTab || "devices";

    if (tab === "help") {
      div.innerHTML = `
        <div class="device-page">
          <div class="page-actions">
            <span class="page-title">Справка</span>
          </div>
          <div class="help-body">${HELP_HTML}</div>
        </div>
      `;
      return;
    }

    if (tab === "signals") {
      div.innerHTML = this.renderSignalHintsPage();
      return;
    }

    let inner = "";
    if (tab === "devices") {
      inner = `<div id="devices" class="devices-block"></div>`;
    } else if (tab === "templates") {
      inner = `<div id="templates" class="templates-block"></div>`;
    } else if (tab === "modules") {
      inner = `<div id="modules" class="modules-block"></div>`;
    } else {
      inner = `<div class="hint">Неизвестная вкладка</div>`;
    }

    div.innerHTML = inner;

    if (tab === "devices") this.renderDevices();
    else if (tab === "templates") this.renderTemplates();
    else if (tab === "modules") this.renderModules();
  },

  renderTemplates() {
    const div = this.shadowRoot.getElementById("templates");
    if (!div) return;
    const oldScroll = div.querySelector(".scroll-block")?.scrollTop || 0;
    div.innerHTML = renderTemplates(this);
    const sb = div.querySelector(".scroll-block");
    if (sb) sb.scrollTop = oldScroll;
  },

  renderModules() {
    const div = this.shadowRoot.getElementById("modules");
    if (!div) return;
    const oldScroll = div.querySelector(".scroll-block")?.scrollTop || 0;
    div.innerHTML = renderModules(this);
    const sb = div.querySelector(".scroll-block");
    if (sb) sb.scrollTop = oldScroll;
  },

  _devicesSearchInput(value) {
    this.devicesSearch = value || "";
    const devicesDiv = this.shadowRoot.getElementById("devices");
    if (!devicesDiv) {
      this.renderDevices();
      return;
    }
    const sb = devicesDiv.querySelector(".scroll-block");
    const oldScroll = sb ? (sb.scrollTop || 0) : 0;
    devicesDiv.innerHTML = this._renderDevicesBlock();
    const sb2 = devicesDiv.querySelector(".scroll-block");
    if (sb2) sb2.scrollTop = oldScroll;
  },

  _deviceMatchesSearch(key, dev, q) {
    if (!q) return true;
    const hay = `${key} ${dev?.device_name || ""} ${dev?.model || ""}`.toLowerCase();
    return hay.includes(q);
  },

  _renderDevicesBlock() {
    const keys = Object.keys(this.manifest || {}).filter(k => !k.startsWith("_"));
    const q = (this.devicesSearch || "").toLowerCase();
    const visibleKeys = keys.filter(k => this._deviceMatchesSearch(k, this.manifest[k], q));
    const collapsed = this.devicesCollapsed;

    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleDevicesCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>Устройства</b>
        <span class="key">${keys.length}</span>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.openNewDevice()">создать устройство</button>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.openDeviceExport()">выгрузить</button>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.openDeviceImport()">загрузить из файла</button>
      </div>
    `;

    if (collapsed) {
      return `<div class="card">${head}</div>`;
    }

    let cards = "";
    if (keys.length === 0) {
      cards = `<div class="hint">Устройств нет.</div>`;
    } else if (visibleKeys.length === 0) {
      cards = `<div class="hint">Нет подходящих устройств.</div>`;
    } else {
      for (const key of visibleKeys) {
        cards += renderDeviceCard(this, key, this.manifest[key]);
      }
    }

    const searchHtml = `
      <input class="search-input" type="text"
        placeholder="Поиск по ключу / имени / модели..."
        value="${esc(this.devicesSearch || "")}"
        oninput="this.getRootNode().host._devicesSearchInput(this.value)">
    `;

    return `
      <div class="card">
        ${head}
        <div class="dev-body">
          ${searchHtml}
          <div class="scroll-block">${cards}</div>
        </div>
      </div>
    `;
  },

  renderDevices() {
    const devicesDiv = this.shadowRoot.getElementById("devices");
    if (!devicesDiv || !this.manifest) return;

    const oldScroll = devicesDiv.querySelector(".scroll-block")?.scrollTop || 0;

    devicesDiv.innerHTML = this._renderDevicesBlock();

    const sb = devicesDiv.querySelector(".scroll-block");
    if (sb) sb.scrollTop = oldScroll;

    devicesDiv.querySelectorAll(".dev-head[data-dev-key]").forEach(el => {
      el.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        ev.stopPropagation();
        this.toggleDevice(el.getAttribute("data-dev-key"));
      });
    });
  },
};