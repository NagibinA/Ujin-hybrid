// ui/actions_templates.js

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
    if (this.showAllTemplateFields) this.showAllTemplateFields.delete(tplKey);
    this.markDirty();
    this.renderAll();
  },
};