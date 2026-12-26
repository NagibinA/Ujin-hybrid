// ui/actions_templates.js
import { isDeviceClassAllowed } from "./constants.js";

export const templateActions = {
  toggleTemplatesCollapsed() {
    this.templatesCollapsed = !this.templatesCollapsed;
    this.renderTemplates();
  },

  toggleTemplate(tplKey) {
    if (this.openTemplates.has(tplKey)) this.openTemplates.delete(tplKey);
    else this.openTemplates.add(tplKey);
    this.renderTemplates();
  },

  toggleAllTemplateFields(tplKey) {
    if (!this.showAllTemplateFields) this.showAllTemplateFields = new Set();
    if (this.showAllTemplateFields.has(tplKey)) this.showAllTemplateFields.delete(tplKey);
    else this.showAllTemplateFields.add(tplKey);
    this.renderTemplates();
  },

  _tplSearchInput(value) {
    this.templateSearch = value || "";
    const listEl = this.shadowRoot && this.shadowRoot.getElementById("templates-list");
    if (!listEl) return;
    const oldScroll = listEl.scrollTop || 0;
    listEl.innerHTML = this._renderTemplateItems();
    listEl.scrollTop = oldScroll;
  },

  _tplFilterInput(value) {
    this.templateTypeFilter = value || "";
    const listEl = this.shadowRoot && this.shadowRoot.getElementById("templates-list");
    if (!listEl) return;
    const oldScroll = listEl.scrollTop || 0;
    listEl.innerHTML = this._renderTemplateItems();
    listEl.scrollTop = oldScroll;
  },

  _renderTemplateItems() {
    const templates = (this.manifest && this.manifest._templates) || {};
    const q = (this.templateSearch || "").toLowerCase();
    const typeFilter = this.templateTypeFilter || "";
    const usageMap = this._templateUsageMap();

    const keys = Object.keys(templates)
      .filter((key) => {
        const tpl = templates[key] || {};
        if (typeFilter && (tpl.type || "") !== typeFilter) return false;
        if (!q) return true;
        const hay = `${key} ${tpl.signal || ""} ${tpl.type || ""} ${tpl.name || ""} ${tpl.name_key || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort();

    if (keys.length === 0) {
      return `<div class="hint" style="padding:8px;">Нет подходящих шаблонов.</div>`;
    }

    let itemsHtml = "";
    for (const tplKey of keys) {
      const tpl = templates[tplKey];
      const isOpen = this.openTemplates.has(tplKey);
      const badge = tpl.disabled ? `<span class="badge unclear">disabled</span>` : "";
      const roleBadge = tpl.role === "key" ? `<span class="badge usage">key</span>` : "";
      const typeBadge = tpl.type ? `<span class="badge">${tpl.type}</span>` : "";
      const sig = tpl.signal || "—";
      const usage = usageMap.get(tplKey) || 0;
      const usageBadge = usage > 0
        ? `<span class="badge usage" title="используется в устройствах" style="cursor:pointer;"
             onclick="event.stopPropagation(); this.getRootNode().host._templateShowUsage('${tplKey}')">×${usage}</span>`
        : "";

      const fieldsHtml = isOpen ? this._renderTemplateFieldsWithUsage(tplKey, tpl) : "";

      itemsHtml += `
        <div class="item">
          <div class="item-head" onclick="this.getRootNode().host.toggleTemplate('${tplKey}')">
            <span class="tri">${isOpen ? "▼" : "▶"}</span>
            <span class="sig">${tplKey}</span>
            <span class="key">${sig}</span>
            ${typeBadge}
            ${roleBadge}
            ${badge}
            ${usageBadge}
            <span class="actions">
              <button class="small danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteTemplate('${tplKey}')">✕</button>
            </span>
          </div>
          <div class="item-body ${isOpen ? "open" : ""}">${fieldsHtml}</div>
        </div>
      `;
    }
    return itemsHtml;
  },

  _renderTemplateFieldsWithUsage(tplKey, tpl) {
    if (typeof this._renderTemplateFields === "function") {
      return this._renderTemplateFields(tplKey, tpl);
    }
    return "";
  },

  _templateShowUsage(tplKey) {
    const usage = this._templateUsage(tplKey);
    if (!usage.length) {
      alert("Шаблон нигде не используется.");
      return;
    }
    const lines = usage.map(u => `• ${u.devKey} / ${u.label} / ${u.section}[${u.index}]`).join("\n");
    alert(`Шаблон "${tplKey}" используется (${usage.length}):\n${lines}`);
  },

  _templateUsageMap() {
    const map = new Map();
    if (!this.manifest) return map;
    const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    for (const devKey of devKeys) {
      const dev = this.manifest[devKey];
      const containers = [["base", dev.base]];
      for (const vid of Object.keys(dev.versions || {})) containers.push([`ver:${vid}`, dev.versions[vid]]);
      for (const [label, container] of containers) {
        if (!container) continue;
        for (const sec of Object.keys(container)) {
          const list = container[sec];
          if (!Array.isArray(list)) continue;
          for (let idx = 0; idx < list.length; idx++) {
            const ref = list[idx];
            if (typeof ref === "string") {
              map.set(ref, (map.get(ref) || 0) + 1);
            }
          }
        }
      }
    }
    return map;
  },

  _templateUsage(tplKey) {
    const usage = [];
    if (!this.manifest) return usage;
    const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    for (const devKey of devKeys) {
      const dev = this.manifest[devKey];
      const containers = [["base", dev.base]];
      for (const vid of Object.keys(dev.versions || {})) containers.push([`ver:${vid}`, dev.versions[vid]]);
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
  },

  renameTemplate(oldKey, newKeyRaw) {
    if (!this.manifest || !this.manifest._templates) return;
    const oldKeyStr = String(oldKey);
    const newKey = String(newKeyRaw || "").trim();
    if (!newKey) {
      alert("Ключ шаблона не может быть пустым.");
      this.renderTemplates();
      return;
    }
    if (!/^[A-Za-z0-9_]+$/.test(newKey)) {
      alert("Ключ шаблона должен быть латиницей (A-Z, a-z, 0-9, _).");
      this.renderTemplates();
      return;
    }
    if (newKey === oldKeyStr) return;
    if (this.manifest._templates[newKey]) {
      alert(`Шаблон "${newKey}" уже существует.`);
      this.renderTemplates();
      return;
    }
    const tpl = this.manifest._templates[oldKeyStr];
    if (!tpl) return;

    const usage = this._templateUsage(oldKeyStr);
    for (const u of usage) {
      const dev = this.manifest[u.devKey];
      const container = u.label === "base" ? dev.base : dev.versions[u.label.slice(4)];
      if (container && Array.isArray(container[u.section]) && container[u.section][u.index] === oldKeyStr) {
        container[u.section][u.index] = newKey;
      }
    }

    delete this.manifest._templates[oldKeyStr];
    this.manifest._templates[newKey] = tpl;

    if (this.openTemplates.has(oldKeyStr)) {
      this.openTemplates.delete(oldKeyStr);
      this.openTemplates.add(newKey);
    }
    if (this.showAllTemplateFields && this.showAllTemplateFields.has(oldKeyStr)) {
      this.showAllTemplateFields.delete(oldKeyStr);
      this.showAllTemplateFields.add(newKey);
    }

    this.markDirty();
    this.renderTemplates();
  },

  toggleTemplateField(tplKey, field) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;

    if (!Array.isArray(tpl.fields)) {
      const type = tpl.type || "sensor";
      const base = (this.manifest._typeFields && this.manifest._typeFields[type]) || null;
      const fallback = [
        "signal", "name", "name_key", "category", "icon",
        "device_class", "unit", "state_class",
      ];
      const arr = new Set(base || fallback);
      for (const k of Object.keys(tpl)) {
        if (k.startsWith("_") || k === "fields") continue;
        arr.add(k);
      }
      tpl.fields = Array.from(arr);
    }

    const idx = tpl.fields.indexOf(field);
    if (idx >= 0) tpl.fields.splice(idx, 1);
    else tpl.fields.push(field);

    if (tpl.fields.length === 0) delete tpl.fields;
    this.markDirty();
    this.renderTemplates();
  },

  resetTemplateFields(tplKey) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;
    delete tpl.fields;
    this.markDirty();
    this.renderTemplates();
  },

  _sensorConfigBlocked(type, category) {
    return (type || "") === "sensor" && (category || "") === "config";
  },

  updateTemplate(tplKey, field, value) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;

    if (field === "category") {
      if (this._sensorConfigBlocked(tpl.type, value)) {
        alert("Сенсору (type: sensor) нельзя категорию config. Разрешены main и diagnostic.");
        this.renderTemplates();
        return;
      }
    } else if (field === "type") {
      const nextType = value || "sensor";
      if (this._sensorConfigBlocked(nextType, tpl.category)) {
        tpl.category = "main";
        alert("У шаблона стоит категория config — при типе sensor она сброшена в main.");
      }
      if (tpl.device_class && !isDeviceClassAllowed(nextType, tpl.device_class)) {
        const old = tpl.device_class;
        delete tpl.device_class;
        alert(`device_class «${old}» несовместим с типом ${nextType} — сброшен.`);
      }
    }

    const boolFields = ["text", "timestamp", "cloud", "disabled"];
    if (boolFields.includes(field)) {
      if (value) tpl[field] = true;
      else delete tpl[field];
    } else if (field === "role") {
      if (value === "key") tpl.role = "key";
      else delete tpl.role;
    } else if (value === "" && ["name", "name_key", "reason", "time_format", "reset_after", "utc"].includes(field)) {
      delete tpl[field];
    } else {
      tpl[field] = value;
    }
    this.markDirty();
    if (field === "type") this.renderTemplates();
  },

  updateTemplateJson(tplKey, field, jsonString) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;
    try {
      const parsed = JSON.parse(jsonString);
      if (JSON.stringify(tpl[field]) === JSON.stringify(parsed)) return;
      tpl[field] = parsed;
      this.markDirty();
    } catch (e) {
      alert("Ошибка в JSON: " + e.message);
    }
  },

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
      const byContainer = new Map();
      for (const u of usage) {
        const dev = this.manifest[u.devKey];
        const container = u.label === "base" ? dev.base : dev.versions[u.label.slice(4)];
        if (!container) continue;
        const key = `${u.devKey}|${u.label}|${u.section}`;
        if (!byContainer.has(key)) byContainer.set(key, { container, section: u.section, indices: [] });
        byContainer.get(key).indices.push(u.index);
      }
      for (const { container, section, indices } of byContainer.values()) {
        const arr = container[section];
        if (!Array.isArray(arr)) continue;
        indices.sort((a, b) => b - a);
        for (const idx of indices) {
          if (arr[idx] === tplKey) arr.splice(idx, 1);
        }
      }
    } else {
      if (!confirm(`Удалить шаблон "${tplKey}"?`)) return;
    }
    delete this.manifest._templates[tplKey];
    this.openTemplates.delete(tplKey);
    if (this.showAllTemplateFields) this.showAllTemplateFields.delete(tplKey);
    this.markDirty();
    this.renderAll();
  },
};