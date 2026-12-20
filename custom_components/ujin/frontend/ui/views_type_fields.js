// ui/views_type_fields.js
import { esc } from "./helpers.js";
import { TYPE_FIELDS, TYPES } from "./constants.js";

const ALL_FIELDS = [
  "signal", "name", "name_key", "category", "icon",
  "device_class", "unit", "state_class",
  "value_map", "options", "features",
  "min", "max", "step",
  "text", "timestamp", "utc", "reset_after",
  "enabled_by", "inverted_by",
  "brightness_max_key", "alarm_key",
  "cloud", "unclear", "reason",
];

export const typeFieldsViews = {
  openTypeFields() {
    this.currentTab = "type_fields";
    this.currentView = null;
    this.currentDevice = null;
    this.renderContent();
  },

  toggleTypeFieldsCollapsed() {
    this.typeFieldsCollapsed = !this.typeFieldsCollapsed;
    this.renderContent();
  },

  toggleTypeField(type, field) {
    if (!TYPE_FIELDS[type]) TYPE_FIELDS[type] = [];
    const list = TYPE_FIELDS[type];
    const idx = list.indexOf(field);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(field);
    this.markDirty();
    this.renderContent();
  },

  renderTypeFieldsPage() {
    const collapsed = !!this.typeFieldsCollapsed;
    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleTypeFieldsCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>Поля по типам</b>
        <span class="key">${TYPES.length}</span>
        <button class="small primary" onclick="event.stopPropagation(); this.getRootNode().host.saveTypeFields()">сохранить</button>
      </div>
    `;

    if (collapsed) return `<div class="card">${head}</div>`;

    const rows = TYPES.map((type) => {
      const fields = TYPE_FIELDS[type] || [];
      const chips = ALL_FIELDS.map((f) => {
        const on = fields.includes(f);
        return `
          <button class="small ${on ? "primary" : ""}" style="margin:2px;"
            onclick="this.getRootNode().host.toggleTypeField('${esc(type)}','${esc(f)}')">
            ${on ? "✓ " : ""}${esc(f)}
          </button>
        `;
      }).join("");

      return `
        <div class="meta-block">
          <div class="meta-title">${esc(type)}</div>
          <div style="display:flex; flex-wrap:wrap; gap:2px;">${chips}</div>
        </div>
      `;
    }).join("");

    return `
      <div class="card">
        ${head}
        <div class="dev-body scroll-block">${rows}</div>
      </div>
    `;
  },

  async saveTypeFields() {
    try {
      await this._hass.callApi("POST", "ujin/type_fields", TYPE_FIELDS);
      this._setStatus("✓", "ok");
    } catch (e) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения полей по типам:", e);
    }
  },

  async loadTypeFields() {
    try {
      const data = await this._hass.callApi("GET", "ujin/type_fields");
      if (data && typeof data === "object") {
        for (const [type, fields] of Object.entries(data)) {
          if (Array.isArray(fields)) TYPE_FIELDS[type] = fields;
        }
      }
    } catch (e) {
      console.warn("Не удалось загрузить поля по типам:", e);
    }
  },
};