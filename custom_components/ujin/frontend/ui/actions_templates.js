// ui/actions_templates.js
import { esc } from "./helpers.js";
import { isDeviceClassAllowed } from "./constants.js";

export const templateActions = {
  toggleTemplatesCollapsed() {
    this.templatesCollapsed = !this.templatesCollapsed;
    this.renderTemplates();
  },

  openTemplateFromDevice(tplKey) {
    if (!tplKey) return;
    this.currentTab = "templates";
    this.currentView = null;
    this.currentDevice = null;
    this._choose = null;
    this._draft = null;
    this.openTemplates.add(tplKey);
    this.renderContent();
    // Прокрутить к шаблону после рендера
    setTimeout(() => {
      const root = this.shadowRoot;
      if (!root) return;
      const el = root.querySelector(`[data-tpl-key="${CSS.escape(tplKey)}"]`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 0);
  },

  toggleTemplate(tplKey) {
    if (this.openTemplates.has(tplKey)) this.openTemplates.delete(tplKey);
    else this.openTemplates.add(tplKey);
    this.renderTemplates();
  },

  toggleTemplateGroup(type) {
    if (!this.collapsedTemplateGroups) this.collapsedTemplateGroups = new Set();
    if (this.collapsedTemplateGroups.has(type)) this.collapsedTemplateGroups.delete(type);
    else this.collapsedTemplateGroups.add(type);
    this._tplRefreshList();
  },

  toggleAllTemplateFields(tplKey) {
    if (!this.showAllTemplateFields) this.showAllTemplateFields = new Set();
    if (this.showAllTemplateFields.has(tplKey)) this.showAllTemplateFields.delete(tplKey);
    else this.showAllTemplateFields.add(tplKey);
    this.renderTemplates();
  },

  _tplSyncFilterButtons() {
    const root = this.shadowRoot;
    if (!root) return;
    const u = root.getElementById("tpl-only-unused-btn");
    const b = root.getElementById("tpl-only-bad-dc-btn");
    if (u) u.classList.toggle("primary", !!this.templateOnlyUnused);
    if (b) b.classList.toggle("primary", !!this.templateOnlyBadDc);
  },

  _tplRefreshList() {
    const listEl = this.shadowRoot && this.shadowRoot.getElementById("templates-list");
    if (!listEl) {
      this.renderTemplates();
      return;
    }
    const oldScroll = listEl.scrollTop || 0;
    listEl.innerHTML = this._renderTemplateItems();
    listEl.scrollTop = oldScroll;
    this._tplSyncFilterButtons();
  },

  _tplSearchInput(value) {
    this.templateSearch = value || "";
    this._tplRefreshList();
  },

  _tplFilterInput(value) {
    this.templateTypeFilter = value || "";
    this._tplRefreshList();
  },

  _tplToggleOnlyUnused() {
    this.templateOnlyUnused = !this.templateOnlyUnused;
    this._tplRefreshList();
  },

  _tplToggleOnlyBadDc() {
    this.templateOnlyBadDc = !this.templateOnlyBadDc;
    this._tplRefreshList();
  },

  _tplResetFilters() {
    this.templateSearch = "";
    this.templateTypeFilter = "";
    this.templateOnlyUnused = false;
    this.templateOnlyBadDc = false;
    this.renderTemplates();
  },

  _tplTypeBadgeColor(type) {
    const colors = {
      sensor: "#e3f2fd",
      binary_sensor: "#e8f5e9",
      switch: "#fff3e0",
      light: "#fffde7",
      valve: "#e0f7fa",
      climate: "#f3e5f5",
      button: "#eceff1",
      select: "#e8eaf6",
      number: "#fce4ec",
      cover: "#fbe9e7",
    };
    return colors[type] || "#e2e8f0";
  },

  _renderTemplateItems() {
    const templates = (this.manifest && this.manifest._templates) || {};
    const q = (this.templateSearch || "").toLowerCase();
    const typeFilter = this.templateTypeFilter || "";
    const onlyUnused = !!this.templateOnlyUnused;
    const onlyBadDc = !!this.templateOnlyBadDc;
    const usageMap = this._templateUsageMap();
    const collapsed = this.collapsedTemplateGroups || new Set();

    const keys = Object.keys(templates)
      .filter((key) => {
        const tpl = templates[key] || {};
        if (typeFilter && (tpl.type || "") !== typeFilter) return false;
        if (onlyUnused && (usageMap.get(key) || 0) > 0) return false;
        if (onlyBadDc) {
          const t = tpl.type || "";
          const dc = tpl.device_class ? String(tpl.device_class).toLowerCase() : "";
          if (!dc || isDeviceClassAllowed(t, dc)) return false;
        }
        if (!q) return true;
        const hay = `${key} ${tpl.signal || ""} ${tpl.type || ""} ${tpl.name || ""} ${tpl.name_key || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort();

    if (keys.length === 0) {
      return `<div class="hint" style="padding:8px;">Нет подходящих шаблонов.</div>`;
    }

    const groups = new Map();
    for (const k of keys) {
      const tpl = templates[k] || {};
      const t = tpl.type || "";
      if (!groups.has(t)) groups.set(t, []);
      groups.get(t).push(k);
    }

    const groupOrder = Array.from(groups.keys()).sort((a, b) => {
      if (a === b) return 0;
      if (a === "") return 1;
      if (b === "") return -1;
      return a.localeCompare(b);
    });

    let itemsHtml = "";
    for (const type of groupOrder) {
      const groupKeys = groups.get(type);
      const isCollapsed = collapsed.has(type);
      const label = type || "(без типа)";
      const bg = this._tplTypeBadgeColor(type);
      const groupHead = `
        <div class="sec-head" style="background:${bg};" onclick="this.getRootNode().host.toggleTemplateGroup('${esc(type)}')">
          <span class="tri">${isCollapsed ? "▶" : "▼"}</span>
          <b>${esc(label)}</b>
          <span class="cnt">${groupKeys.length}</span>
        </div>
      `;
      let body = "";
      if (!isCollapsed) {
        for (const tplKey of groupKeys) {
          const tpl = templates[tplKey];
          const isOpen = this.openTemplates.has(tplKey);
          const badge = tpl.disabled ? `<span class="badge unclear">disabled</span>` : "";
          const roleBadge = tpl.role === "key" ? `<span class="badge usage">key</span>` : "";
          const sig = tpl.signal || "—";
          const usage = usageMap.get(tplKey) || 0;
          const usageBadge = usage > 0
            ? `<span class="badge usage" title="используется в устройствах" style="cursor:pointer;"
                 onclick="event.stopPropagation(); this.getRootNode().host._templateShowUsage('${tplKey}')">×${usage}</span>`
            : "";
          const dc = tpl.device_class ? String(tpl.device_class).toLowerCase() : "";
          const dcBad = dc && !isDeviceClassAllowed(tpl.type || "", dc);
          const dcBadge = dcBad ? `<span class="badge err" title="device_class не для типа">bad dc</span>` : "";

          const fieldsHtml = isOpen ? this._renderTemplateFieldsWithUsage(tplKey, tpl) : "";

          body += `
            <div class="item" data-tpl-key="${esc(tplKey)}">
              <div class="item-head" onclick="this.getRootNode().host.toggleTemplate('${tplKey}')">
                <span class="tri">${isOpen ? "▼" : "▶"}</span>
                <span class="sig">${tplKey}</span>
                <span class="key">${sig}</span>
                ${roleBadge}
                ${badge}
                ${dcBadge}
                ${usageBadge}
                <span class="actions">
                  <button class="small danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteTemplate('${tplKey}')">✕</button>
                </span>
              </div>
              <div class="item-body ${isOpen ? "open" : ""}">${fieldsHtml}</div>
            </div>
          `;
        }
      }
      itemsHtml += `
        <div class="sec" style="margin-bottom:6px;">
          ${groupHead}
          <div class="sec-body open" style="display:${isCollapsed ? "none" : "block"};">${body}</div>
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
    } else if (field === "min" || field === "max" || field === "step"
               || field === "position_max" || field === "tilt_max") {
      if (value === "" || value === null || value === undefined) {
        delete tpl[field];
      } else {
        const n = Number(value);
        if (!isNaN(n)) tpl[field] = n;
      }
    } else if (field === "value_map" || field === "options" || field === "features") {
      const empty = value === "" || value === null || value === undefined
        || (typeof value === "object" && Object.keys(value).length === 0)
        || (Array.isArray(value) && value.length === 0);
      if (empty) delete tpl[field];
      else tpl[field] = value;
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