// ui/actions_features.js

export const featureActions = {
  _featureTarget(refName, devKey, containerType, versionId, section, index) {
    if (refName) return this.manifest._templates[refName] || null;
    const container = this._resolveContainer(devKey, containerType, versionId);
    if (!container || !container[section]) return null;
    const ref = container[section][index];
    return (ref && typeof ref === "object") ? ref : null;
  },

  _afterFeatureChange(refName) {
    if (refName) this.renderTemplates();
    else if (this.currentDevice) this.renderContent();
    else this.renderDevices();
  },

  _parseFeatureNumber(value) {
    if (value === undefined || value === null) return undefined;
    const trimmed = String(value).trim();
    if (trimmed === "") return undefined;
    const n = Number(trimmed);
    return isNaN(n) ? trimmed : n;
  },

  updateFeatureField(refName, devKey, containerType, versionId, section, index, field, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object" || Array.isArray(obj.features)) obj.features = {};
    obj.features[field] = value;
    this.markDirty();
  },

  updateFeatureNumber(refName, devKey, containerType, versionId, section, index, field, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object" || Array.isArray(obj.features)) obj.features = {};
    const parsed = this._parseFeatureNumber(value);
    if (parsed === undefined) {
      delete obj.features[field];
    } else {
      obj.features[field] = parsed;
    }
    this.markDirty();
  },

  updateFeaturePresetNumber(refName, devKey, containerType, versionId, section, index, presetIdx, field, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.preset)) return;
    const p = obj.features.preset[presetIdx];
    if (!p) return;
    const parsed = this._parseFeatureNumber(value);
    if (parsed === undefined) {
      delete p[field];
    } else {
      p[field] = parsed;
    }
    this.markDirty();
  },

  updateFeatureListItem(refName, devKey, containerType, versionId, section, index, listKey, itemIdx, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object") obj.features = {};
    if (!Array.isArray(obj.features[listKey])) obj.features[listKey] = [];
    obj.features[listKey][itemIdx] = value;
    this.markDirty();
  },

  addFeatureListItem(refName, devKey, containerType, versionId, section, index, listKey) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object") obj.features = {};
    if (!Array.isArray(obj.features[listKey])) obj.features[listKey] = [];
    obj.features[listKey].push("");
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  deleteFeatureListItem(refName, devKey, containerType, versionId, section, index, listKey, itemIdx) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features[listKey])) return;
    obj.features[listKey].splice(itemIdx, 1);
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  updateFeatureModeValue(refName, devKey, containerType, versionId, section, index, modeIdx, rawValue) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.mode)) return;
    const m = obj.features.mode[modeIdx];
    if (!m) return;

    const trimmed = String(rawValue).trim();
    if (trimmed.includes(",")) {
      m.value = trimmed.split(",").map(s => {
        const n = Number(s.trim());
        return (s.trim() !== "" && !isNaN(n)) ? n : s.trim();
      });
    } else {
      const n = Number(trimmed);
      m.value = (trimmed !== "" && !isNaN(n)) ? n : rawValue;
    }
    this.markDirty();
  },

  updateFeatureModeField(refName, devKey, containerType, versionId, section, index, modeIdx, field, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.mode)) return;
    const m = obj.features.mode[modeIdx];
    if (!m) return;
    m[field] = value;
    this.markDirty();
  },

  addFeatureMode(refName, devKey, containerType, versionId, section, index) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object") obj.features = {};
    if (!Array.isArray(obj.features.mode)) obj.features.mode = [];
    obj.features.mode.push({ value: 0, hvac: "off", name: "" });
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  deleteFeatureMode(refName, devKey, containerType, versionId, section, index, modeIdx) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.mode)) return;
    obj.features.mode.splice(modeIdx, 1);
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  updateFeaturePresetField(refName, devKey, containerType, versionId, section, index, presetIdx, field, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.preset)) return;
    const p = obj.features.preset[presetIdx];
    if (!p) return;

    if (field === "value") {
      const trimmed = String(value).trim();
      const n = Number(trimmed);
      p.value = (trimmed !== "" && !isNaN(n)) ? n : value;
    } else {
      p[field] = value;
    }
    this.markDirty();
  },

  addFeaturePreset(refName, devKey, containerType, versionId, section, index) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!obj.features || typeof obj.features !== "object") obj.features = {};
    if (!Array.isArray(obj.features.preset)) obj.features.preset = [];
    obj.features.preset.push({ value: 0, name: "" });
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  deleteFeaturePreset(refName, devKey, containerType, versionId, section, index, presetIdx) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !obj.features || !Array.isArray(obj.features.preset)) return;
    obj.features.preset.splice(presetIdx, 1);
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  updateFeatureArrayItem(refName, devKey, containerType, versionId, section, index, idx, value) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !Array.isArray(obj.features)) return;
    obj.features[idx] = value;
    this.markDirty();
  },

  addFeatureArrayItem(refName, devKey, containerType, versionId, section, index) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj) return;
    if (!Array.isArray(obj.features)) obj.features = [];
    obj.features.push("");
    this.markDirty();
    this._afterFeatureChange(refName);
  },

  deleteFeatureArrayItem(refName, devKey, containerType, versionId, section, index, idx) {
    const obj = this._featureTarget(refName, devKey, containerType, versionId, section, index);
    if (!obj || !Array.isArray(obj.features)) return;
    obj.features.splice(idx, 1);
    this.markDirty();
    this._afterFeatureChange(refName);
  },
};