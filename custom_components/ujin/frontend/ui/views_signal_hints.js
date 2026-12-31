// ui/views_signal_hints.js
import { esc, renderSelect } from "./helpers.js";
import {
  TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES
} from "./constants.js";
import { SIGNAL_HINTS } from "./signal_hints.js";

export const signalHintsViews = {
  openSignalHints() {
    this.currentTab = "signals";
    this.currentView = null;
    this.currentDevice = null;
    this.renderContent();
  },

  _signalHintKey(signal) {
    return `signal:${signal}`;
  },

  toggleSignalHint(signal) {
    const key = this._signalHintKey(signal);
    const willOpen = !this.openSignalHints.has(key);
    if (willOpen) this.openSignalHints.add(key);
    else this.openSignalHints.delete(key);

    const root = this.shadowRoot;
    if (!root) return;

    const item = root.querySelector(`.item[data-hint-key="${CSS.escape(signal)}"]`);
    if (!item) {
      this.renderContent();
      return;
    }

    const head = item.querySelector(".item-head .tri");
    const body = item.querySelector(".item-body");
    if (head) head.textContent = willOpen ? "▼" : "▶";
    if (body) body.style.display = willOpen ? "block" : "none";
  },

  toggleSignalHintsCollapsed() {
    this.signalHintsCollapsed = !this.signalHintsCollapsed;
    this.renderContent();
  },

  _signalHintsSearchInput(value) {
    this.signalHintsSearch = value || "";
    this._refreshSignalHintsList();
  },

  _signalHintsTypeFilter(value) {
    this.signalHintsTypeFilter = value || "";
    this._refreshSignalHintsList();
  },

  _signalHintsCategoryFilter(value) {
    this.signalHintsCategoryFilter = value || "";
    this._refreshSignalHintsList();
  },

  _signalHintsResetFilters() {
    this.signalHintsSearch = "";
    this.signalHintsTypeFilter = "";
    this.signalHintsCategoryFilter = "";
    this._refreshSignalHintsList();
  },

  _signalHintsFilteredEntries() {
    const q = (this.signalHintsSearch || "").toLowerCase();
    const tf = this.signalHintsTypeFilter || "";
    const cf = this.signalHintsCategoryFilter || "";
    return Object.entries(SIGNAL_HINTS)
      .filter(([signal, h]) => {
        if (tf && (h.type || "") !== tf) return false;
        if (cf && (h.category || "") !== cf) return false;
        if (!q) return true;
        const hay = `${signal} ${h.name || ""} ${h.description || ""} ${h.type || ""} ${h.category || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => a[0].localeCompare(b[0]));
  },

  _refreshSignalHintsList() {
    const listEl = this.shadowRoot.getElementById("signal-hints-list");
    if (listEl) {
      const oldScroll = listEl.scrollTop || 0;
      listEl.innerHTML = this._renderSignalHintItems();
      listEl.scrollTop = oldScroll;
    }
    const cnt = this.shadowRoot.getElementById("signal-hints-count");
    if (cnt) cnt.textContent = this._signalHintsCounterText();
  },

  _signalHintsCounterText() {
    const total = Object.keys(SIGNAL_HINTS || {}).length;
    const shown = this._signalHintsFilteredEntries().length;
    return shown === total ? `всего: ${total}` : `показано ${shown} из ${total}`;
  },

  _renderSignalHintItems() {
    const entries = this._signalHintsFilteredEntries();

    if (entries.length === 0) {
      return `<div class="hint" style="padding:8px;">Нет подходящих ключей.</div>`;
    }

    let html = "";
    for (const [signal, h] of entries) {
      const key = this._signalHintKey(signal);
      const isOpen = this.openSignalHints.has(key);
      const typeBadge = h.type ? `<span class="badge">${esc(h.type)}</span>` : "";
      const catBadge = h.category ? `<span class="badge usage">${esc(h.category)}</span>` : "";
      const name = h.name || signal;

      const body = `
        <div class="item-body" style="display:${isOpen ? "block" : "none"};">
          <div class="field"><label title="type">Тип</label>
            ${renderSelect(TYPES, h.type || "sensor", `this.getRootNode().host.updateSignalHint('${esc(signal)}','type',this.value)`)}
          </div>
          <div class="field"><label title="name">Название</label>
            <input type="text" value="${esc(h.name || "")}"
              onchange="this.getRootNode().host.updateSignalHint('${esc(signal)}','name',this.value)">
          </div>
          <div class="field"><label title="description">Описание</label>
            <input type="text" value="${esc(h.description || "")}"
              onchange="this.getRootNode().host.updateSignalHint('${esc(signal)}','description',this.value)">
          </div>
          <div class="field"><label title="device_class">Класс устройства</label>
            ${renderSelect(DEVICE_CLASSES, h.device_class || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','device_class',this.value)`)}
          </div>
          <div class="field"><label title="unit">Единица</label>
            ${renderSelect(UNITS, h.unit || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','unit',this.value)`)}
          </div>
          <div class="field"><label title="state_class">Класс состояния</label>
            ${renderSelect(STATE_CLASSES, h.state_class || "", `this.getRootNode().host.updateSignalHint('${esc(signal)}','state_class',this.value)`)}
          </div>
          <div class="field"><label title="category">Категория</label>
            ${renderSelect(CATEGORIES, h.category || "main", `this.getRootNode().host.updateSignalHint('${esc(signal)}','category',this.value)`)}
          </div>
          <div class="form-actions">
            <button class="small danger" onclick="this.getRootNode().host.deleteSignalHint('${esc(signal)}')">удалить из базы</button>
          </div>
        </div>
      `;

      html += `
        <div class="item" data-hint-key="${esc(signal)}">
          <div class="item-head" onclick="this.getRootNode().host.toggleSignalHint('${esc(signal)}')">
            <span class="tri">${isOpen ? "▼" : "▶"}</span>
            <span class="sig">${esc(signal)}</span>
            <span class="key">${esc(name)}</span>
            ${typeBadge}
            ${catBadge}
          </div>
          ${body}
        </div>
      `;
    }
    return html;
  },

  renderSignalHintsPage() {
    const keys = Object.keys(SIGNAL_HINTS || {});
    const collapsed = !!this.signalHintsCollapsed;

    const head = `
      <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleSignalHintsCollapsed()">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>База ключей</b>
        <span class="key" id="signal-hints-count">${esc(this._signalHintsCounterText())}</span>
        <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.addSignalHint()">добавить ключ</button>
        <button class="small primary" onclick="event.stopPropagation(); this.getRootNode().host.saveSignalHints()">сохранить базу</button>
      </div>
    `;

    if (collapsed) {
      return `<div class="card">${head}</div>`;
    }

    const typeSel = renderSelect(
      ["", ...TYPES],
      this.signalHintsTypeFilter || "",
      `this.getRootNode().host._signalHintsTypeFilter(this.value)`
    );
    const catSel = renderSelect(
      ["", ...CATEGORIES],
      this.signalHintsCategoryFilter || "",
      `this.getRootNode().host._signalHintsCategoryFilter(this.value)`
    );

    return `
      <div class="card">
        ${head}
        <div class="dev-body">
          <div class="ui-filter-row">
            <input class="ui-filter-input" type="text"
              placeholder="Поиск по ключу / названию / описанию..."
              value="${esc(this.signalHintsSearch || "")}"
              oninput="this.getRootNode().host._signalHintsSearchInput(this.value)">
            <div class="ui-filter-select">${typeSel}</div>
            <div class="ui-filter-select">${catSel}</div>
            <button class="ui-filter-btn" onclick="this.getRootNode().host._signalHintsResetFilters()">сбросить</button>
          </div>
          <div id="signal-hints-list" class="scroll-block" style="border:none; background:transparent; padding:0;">
            ${this._renderSignalHintItems()}
          </div>
        </div>
      </div>
    `;
  },

  updateSignalHint(signal, field, value) {
    if (!signal || !SIGNAL_HINTS[signal]) return;
    const entry = SIGNAL_HINTS[signal];
    if (value === "" && (field === "device_class" || field === "unit" || field === "state_class" || field === "description")) {
      delete entry[field];
    } else {
      entry[field] = value;
    }
    this.markDirty();
  },

  addSignalHint() {
    const raw = prompt("Ключ (signal), например, term или my_signal:", "");
    if (raw === null) return;
    const signal = String(raw || "").trim();
    if (!signal) return;
    if (SIGNAL_HINTS[signal]) {
      alert(`Ключ "${signal}" уже есть в базе.`);
      this.openSignalHints.add(this._signalHintKey(signal));
      this.renderContent();
      return;
    }
    SIGNAL_HINTS[signal] = {
      type: "sensor",
      device_class: "",
      unit: "",
      state_class: "",
      category: "main",
      name: signal,
      description: "",
    };
    this.openSignalHints.add(this._signalHintKey(signal));
    this.markDirty();
    this.renderContent();
  },

  deleteSignalHint(signal) {
    if (!signal) return;
    if (!confirm(`Удалить ключ "${signal}" из базы?`)) return;
    delete SIGNAL_HINTS[signal];
    this.openSignalHints.delete(this._signalHintKey(signal));
    this.markDirty();
    this.saveSignalHints();
    this.renderContent();
  },

  async saveSignalHints() {
    try {
      await this._hass.callApi("POST", "ujin/signal_hints", SIGNAL_HINTS);
      this._setStatus("✓", "ok");
    } catch (e) {
      this._setStatus("✕", "err");
      console.error("Ошибка сохранения базы сигналов:", e);
    }
  },

  async loadSignalHints() {
    try {
      const data = await this._hass.callApi("GET", "ujin/signal_hints");
      if (data && typeof data === "object") {
        for (const [k, v] of Object.entries(data)) {
          SIGNAL_HINTS[k] = v;
        }
      }
    } catch (e) {
      console.warn("Не удалось загрузить базу сигналов:", e);
    }
  },
};