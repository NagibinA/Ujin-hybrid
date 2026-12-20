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

  renameTemplate(oldKey, rawNewKey) {
    const newKey = String(rawNewKey || "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!newKey || newKey === oldKey) return;
    if (!this.manifest || !this.manifest._templates) return;
    if (!this.manifest._templates[oldKey]) return;
    if (this.manifest._templates[newKey]) {
      alert(`Шаблон "${newKey}" уже существует.`);
      this.renderTemplates();
      return;
    }

    // 1. Перенос шаблона.
    this.manifest._templates[newKey] = this.manifest._templates[oldKey];
    delete this.manifest._templates[oldKey];

    // 2. Замена ссылок во всех устройствах/версиях/секциях.
    const devKeys = Object.keys(this.manifest).filter(k => !k.startsWith("_"));
    for (const devKey of devKeys) {
      const dev = this.manifest[devKey];
      const containers = [dev.base, ...Object.values(dev.versions || {})];
      for (const c of containers) {
        if (!c || typeof c !== "object") continue;
        for (const sec of Object.keys(c)) {
          const list = c[sec];
          if (!Array.isArray(list)) continue;
          for (let i = 0; i < list.length; i++) {
            if (list[i] === oldKey) list[i] = newKey;
          }
        }
      }
    }

    // 3. openTemplates: старый ключ → новый.
    if (this.openTemplates.has(oldKey)) {
      this.openTemplates.delete(oldKey);
      this.openTemplates.add(newKey);
    }

    this.markDirty();
    this.renderTemplates();
  },

  updateTemplate(tplKey, field, value) {
    const tpl = this.manifest._templates[tplKey];
    if (!tpl) return;

    const current = tpl[field];
    const boolFields = ["text", "timestamp", "cloud", "unclear"];
    let changed = false;

    if (boolFields.includes(field)) {
      const next = !!value;
      if (!!current === next) return;
      if (next) tpl[field] = true;
      else delete tpl[field];
      changed = true;
    } else if (field === "role") {
      const next = value === "key" ? "key" : undefined;
      if ((current || undefined) === next) return;
      if (next) tpl.role = next;
      else delete tpl.role;
      changed = true;
    } else if (value === "" && ["name", "name_key", "reason", "reset_after", "utc"].includes(field)) {
      if (current === undefined) return;
      delete tpl[field];
      changed = true;
    } else {
      if (current === value) return;
      tpl[field] = value;
      changed = true;
    }

    if (changed) this.markDirty();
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
    this.markDirty();
    this.renderAll();
  },
};