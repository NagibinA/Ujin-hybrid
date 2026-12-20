// ui/views_list.js
import { renderDeviceCard } from "../render.js";
import { renderTemplates } from "./templates.js";
import { renderModules } from "./modules.js";
import { HELP_HTML } from "./help.js";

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

  renderDevices() {
    const devicesDiv = this.shadowRoot.getElementById("devices");
    if (!devicesDiv || !this.manifest) return;

    const oldScroll = devicesDiv.querySelector(".scroll-block")?.scrollTop || 0;

    const keys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    const collapsed = this.devicesCollapsed;

    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleDevicesCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>Устройства</b>
        <span class="key">${keys.length}</span>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.openNewDevice()">создать устройство</button>
      </div>
    `;

    if (collapsed) {
      devicesDiv.innerHTML = `<div class="card">${head}</div>`;
      return;
    }

    let cards = "";
    if (keys.length === 0) {
      cards = `<div class="hint">Устройств нет.</div>`;
    } else {
      for (const key of keys) {
        cards += renderDeviceCard(this, key, this.manifest[key]);
      }
    }

    devicesDiv.innerHTML = `
      <div class="card">
        ${head}
        <div class="dev-body scroll-block">${cards}</div>
      </div>
    `;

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