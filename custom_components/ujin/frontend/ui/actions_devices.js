// ui/actions_devices.js

export const deviceActions = {
  _isChildDevice(devKey, dev) {
    const key = String(devKey || "").toLowerCase();
    const model = String((dev && dev.model) || "").toLowerCase();

    if (model.startsWith("ujin-module-m") || key.startsWith("ujin-module-m")) return true;

    const modules = (this.manifest && this.manifest._modules) || {};
    for (const m of Object.values(modules)) {
      const mm = String(m || "").toLowerCase();
      if (mm && (mm === model || mm === key)) return true;
    }
    return false;
  },

  updateName(key, value) {
    if (this.manifest && this.manifest[key]) {
      this.manifest[key].device_name = value;
      this.markDirty();
      const title = this.shadowRoot.querySelector(".page-title");
      if (title && this.currentDevice === key) title.textContent = value || key;
    }
  },

  updateField(devKey, field, value) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    if (value === "" && field !== "device_name") delete dev[field];
    else dev[field] = value;
    this.markDirty();
  },

  addVersion(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    if (this._isChildDevice(devKey, dev)) {
      alert("Дочерние модули (ZigBee) не используют версии — дельта-версии для них не нужны.");
      return;
    }
    const raw = prompt("Версия (например, 2.8.2):", "");
    if (!raw) return;
    const vid = String(raw).trim();
    if (!vid) return;
    if (!dev.versions) dev.versions = {};
    if (dev.versions[vid]) {
      alert(`Версия "${vid}" уже существует.`);
      return;
    }
    dev.versions[vid] = {
      switches: [], binary_sensors: [], sensors: [], meters: [], numbers: [],
      lights: [], valves: [], climate: [], buttons: [], selects: [], texts: [],
      covers: [], unclear: []
    };
    this.openVersions.add(`${devKey}_${vid}`);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  deleteVersion(devKey, vid) {
    const dev = this.manifest[devKey];
    if (!dev || !dev.versions || !dev.versions[vid]) return;
    if (!confirm(`Удалить версию "${vid}" (её дельту)?`)) return;
    delete dev.versions[vid];
    this.openVersions.delete(`${devKey}_${vid}`);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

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

    for (const s of Array.from(this.openSections)) if (s.startsWith(devKey + "_")) this.openSections.delete(s);
    for (const s of Array.from(this.openItems)) if (s.startsWith(devKey + "_")) this.openItems.delete(s);
    for (const s of Array.from(this.openVersions)) if (s.startsWith(devKey + "_")) this.openVersions.delete(s);

    if (this.currentDevice === devKey) this.currentDevice = null;
    this.markDirty();
    this.renderAll();
  },

  toggleDevicesCollapsed() {
    this.devicesCollapsed = !this.devicesCollapsed;
    this.renderDevices();
  },

  toggleDevice(devKey) {
    const collapsedNow = !this.collapsedDevices.has(devKey);
    if (collapsedNow) this.collapsedDevices.add(devKey);
    else this.collapsedDevices.delete(devKey);

    const root = this.shadowRoot;
    if (!root) return;

    const head = root.querySelector(`.dev-head[data-dev-key="${devKey}"]`);
    const body = head ? head.nextElementSibling : null;

    if (head && body && body.classList && body.classList.contains("dev-body")) {
      const tri = head.querySelector(".tri");
      if (tri) tri.textContent = collapsedNow ? "▶" : "▼";
      body.style.display = collapsedNow ? "none" : "";
      return;
    }

    this.renderDevices();
  },

  openDevice(devKey) {
    this.currentDevice = devKey;
    this.currentView = null;
    this.renderContent();
  },

  closeDevice() {
    this.currentDevice = null;
    this.renderContent();
  },
};