// ui/actions_sections.js

export const sectionActions = {
  _resolveContainer(devKey, containerType, versionId) {
    const dev = this.manifest[devKey];
    if (!dev) return null;
    return containerType === "base" ? dev.base : dev.versions[versionId];
  },

  _getTargetObject(devKey, containerType, versionId, section, index, refName) {
    if (refName) return this.manifest._templates[refName] || null;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return null;
    const ref = container[section][index];
    return (ref && typeof ref === "object") ? ref : null;
  },

  toggleSection(secId) {
    if (this.openSections.has(secId)) this.openSections.delete(secId);
    else this.openSections.add(secId);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  toggleItem(itemId) {
    if (this.openItems.has(itemId)) this.openItems.delete(itemId);
    else this.openItems.add(itemId);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  toggleVersion(devKey, vid) {
    const key = `${devKey}_${vid}`;
    if (this.openVersions.has(key)) this.openVersions.delete(key);
    else this.openVersions.add(key);
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  updateItem(devKey, containerType, versionId, section, index, field, value) {
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;
    const ref = container[section][index];
    if (typeof ref === "string") {
      this.updateTemplate(ref, field, value);
    } else if (ref && typeof ref === "object") {
      if (ref[field] === value) return;
      ref[field] = value;
      this.markDirty();
    }
  },

  updateItemJson(devKey, containerType, versionId, section, index, field, jsonString) {
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return;
    const ref = container[section][index];
    if (typeof ref === "string") {
      this.updateTemplateJson(ref, field, jsonString);
    } else if (ref && typeof ref === "object") {
      try {
        const parsed = JSON.parse(jsonString);
        if (JSON.stringify(ref[field]) === JSON.stringify(parsed)) return;
        ref[field] = parsed;
        this.markDirty();
      } catch (e) {
        alert("Ошибка в JSON: " + e.message);
      }
    }
  },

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
  },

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
  },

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
  },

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

    if (!tpl.reason) tpl.reason = "Не подтверждено.";
    tpl.unclear = true;
    container[section].splice(index, 1);
    container.unclear.push(ref);
    this.markDirty();
    if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  updateOptionField(devKey, containerType, versionId, section, index, refName, optIndex, key, value) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!Array.isArray(obj.options)) obj.options = [];
    if (!obj.options[optIndex]) obj.options[optIndex] = {};
    const item = obj.options[optIndex];

    if (key === "value") {
      const trimmed = value.trim();
      const num = Number(trimmed);
      const parsed = (trimmed !== "" && !isNaN(num)) ? num : value;
      if (item.value === parsed) return;
      item.value = parsed;
    } else {
      if (item[key] === value) return;
      item[key] = value;
    }
    this.markDirty();
  },

  addOption(devKey, containerType, versionId, section, index, refName) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!Array.isArray(obj.options)) obj.options = [];
    obj.options.push({ value: 0, label: "" });
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  deleteOption(devKey, containerType, versionId, section, index, refName, optIndex) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj || !Array.isArray(obj.options)) return;
    obj.options.splice(optIndex, 1);
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  updateValueMapField(devKey, containerType, versionId, section, index, refName, oldKey, newKey, newVal) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!obj.value_map || typeof obj.value_map !== "object") obj.value_map = {};

    const finalKey = (newKey !== undefined && newKey !== null) ? String(newKey) : String(oldKey);
    const finalVal = newVal !== undefined ? String(newVal) : "";

    const oldVal = obj.value_map[String(oldKey)];
    if (String(oldKey) === finalKey && oldVal === finalVal) return;

    if (oldKey !== undefined && oldKey !== null && String(oldKey) !== finalKey) {
      delete obj.value_map[oldKey];
    }
    obj.value_map[finalKey] = finalVal;
    this.markDirty();
  },

  addValueMapEntry(devKey, containerType, versionId, section, index, refName) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj) return;
    if (!obj.value_map || typeof obj.value_map !== "object") obj.value_map = {};
    let n = 1;
    while (obj.value_map[String(n)] !== undefined) n++;
    obj.value_map[String(n)] = "";
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },

  deleteValueMapEntry(devKey, containerType, versionId, section, index, refName, key) {
    const obj = this._getTargetObject(devKey, containerType, versionId, section, index, refName);
    if (!obj || !obj.value_map) return;
    delete obj.value_map[key];
    this.markDirty();
    if (refName) this.renderTemplates(); else if (this.currentDevice) this.renderContent(); else this.renderDevices();
  },
};