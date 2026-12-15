// ui/templates.js
import {
  TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES, TYPE_TO_DOMAIN
} from "./constants.js";
import { esc, renderSelect, getTranslation } from "./helpers.js";

export function renderTemplates(host) {
  const templates = (host.manifest && host.manifest._templates) || {};
  const keys = Object.keys(templates);
  const collapsed = host.templatesCollapsed;

  const head = `
    <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleTemplatesCollapsed()">
      <span class="tri">${collapsed ? "▶" : "▼"}</span>
      <b>Шаблоны</b>
      <span class="key">${keys.length}</span>
      <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.addTemplate()">+ шаблон</button>
    </div>
  `;

  if (collapsed) return `<div class="card">${head}</div>`;

  if (keys.length === 0) {
    return `
      <div class="card">
        ${head}
        <div class="dev-body"><div class="hint">Шаблонов пока нет.</div></div>
      </div>
    `;
  }

  let itemsHtml = "";
  for (const tplKey of keys) {
    const tpl = templates[tplKey];
    const isOpen = host.openTemplates.has(tplKey);
    const badge = tpl.unclear ? `<span class="badge unclear">unclear</span>` : "";
    const typeBadge = tpl.type ? `<span class="badge">${tpl.type}</span>` : "";
    const sig = tpl.signal || "—";
    const usage = host._templateUsage(tplKey).length;
    const usageBadge = usage > 0 ? `<span class="badge usage">×${usage}</span>` : "";

    const fieldsHtml = isOpen ? renderTemplateFields(host, tplKey, tpl) : "";

    itemsHtml += `
      <div class="item">
        <div class="item-head" onclick="this.getRootNode().host.toggleTemplate('${tplKey}')">
          <span class="tri">${isOpen ? "▼" : "▶"}</span>
          <span class="sig">${tplKey}</span>
          <span class="key">${sig}</span>
          ${typeBadge}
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

  return `
    <div class="card">
      ${head}
      <div class="dev-body">${itemsHtml}</div>
    </div>
  `;
}

function renderTemplateValueMap(host, tplKey, tpl) {
  const map = (tpl.value_map && typeof tpl.value_map === "object") ? tpl.value_map : {};
  const keys = Object.keys(map);

  let rows = "";
  for (const k of keys) {
    rows += `
      <div class="kv-row">
        <input class="kv-key" type="text" value="${esc(k)}"
          onchange="this.getRootNode().host.updateValueMapField(null,null,null,null,null,'${tplKey}','${esc(k)}',this.value,this.nextElementSibling.value)">
        <input class="kv-val" type="text" value="${esc(map[k])}"
          onchange="this.getRootNode().host.updateValueMapField(null,null,null,null,null,'${tplKey}','${esc(k)}',this.previousElementSibling.value,this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteValueMapEntry(null,null,null,null,null,'${tplKey}','${esc(k)}')">✕</button>
      </div>
    `;
  }

  return `
    <div class="field" style="flex-direction: column; align-items: flex-start;">
      <label>value_map</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addValueMapEntry(null,null,null,null,null,'${tplKey}')">+ значение</button>
      </div>
    </div>
  `;
}

function renderTemplateOptions(host, tplKey, tpl) {
  const list = Array.isArray(tpl.options) ? tpl.options : [];

  let rows = "";
  list.forEach((o, oi) => {
    const val = o && o.value !== undefined ? o.value : "";
    const label = o && o.label !== undefined ? o.label : "";
    rows += `
      <div class="kv-row">
        <input class="kv-key" type="text" value="${esc(val)}" placeholder="value"
          onchange="this.getRootNode().host.updateOptionField(null,null,null,null,null,'${tplKey}',${oi},'value',this.value)">
        <input class="kv-val" type="text" value="${esc(label)}" placeholder="label"
          onchange="this.getRootNode().host.updateOptionField(null,null,null,null,null,'${tplKey}',${oi},'label',this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteOption(null,null,null,null,null,'${tplKey}',${oi})">✕</button>
      </div>
    `;
  });

  return `
    <div class="field" style="flex-direction: column; align-items: flex-start;">
      <label>options</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addOption(null,null,null,null,null,'${tplKey}')">+ вариант</button>
      </div>
    </div>
  `;
}

function renderTemplateFields(host, tplKey, tpl) {
  const upd = `this.getRootNode().host.updateTemplate('${tplKey}'`;
  const updJson = `this.getRootNode().host.updateTemplateJson('${tplKey}'`;

  const name = tpl.name || "";
  const nameKey = tpl.name_key || "";
  const domain = TYPE_TO_DOMAIN[tpl.type] || tpl.type || "";
  const translation = getTranslation(host, domain, nameKey);

  let html = `
    <div class="field"><label>type</label>${renderSelect(TYPES, tpl.type, `${upd},'type',this.value)`)}</div>
    <div class="field"><label>signal</label><input type="text" value="${tpl.signal || ""}" onchange="${upd},'signal',this.value)"></div>
    <div class="field"><label>name</label><input type="text" value="${name}" onchange="${upd},'name',this.value)"></div>
    <div class="field"><label>name_key</label><input type="text" value="${nameKey}" onchange="${upd},'name_key',this.value)"></div>
    <div class="field">
      <label>Перевод</label>
      ${
        nameKey
          ? `<input type="text" value="${translation}" placeholder="Введите перевод для ${domain}.${nameKey}"
              onchange="this.getRootNode().host.updateTranslation('${domain}', '${nameKey}', this.value)">
             ${translation ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${translation}</span>` : `<span class="hint" style="margin-left:8px;color:#b7791f;">нет перевода</span>`}`
          : `<span class="hint" style="color:#b7791f;">сначала задайте name_key</span>`
      }
    </div>
    <div class="field"><label>category</label>${renderSelect(CATEGORIES, tpl.category, `${upd},'category',this.value)`)}</div>
    <div class="field">
      <label>icon</label>
      <div style="flex:1; min-width:0;">
        <ha-icon-picker value="${tpl.icon || ""}" onchange="${upd},'icon',this.value)"></ha-icon-picker>
      </div>
    </div>
    <div class="field"><label>device_class</label>${renderSelect(DEVICE_CLASSES, tpl.device_class, `${upd},'device_class',this.value)`)}</div>
    <div class="field"><label>unit</label>${renderSelect(UNITS, tpl.unit, `${upd},'unit',this.value)`)}</div>
    <div class="field"><label>state_class</label>${renderSelect(STATE_CLASSES, tpl.state_class, `${upd},'state_class',this.value)`)}</div>
    <div class="field"><label>text</label><input type="checkbox" ${tpl.text ? "checked" : ""} onchange="${upd},'text',this.checked)"></div>
    <div class="field"><label>cloud</label><input type="checkbox" ${tpl.cloud ? "checked" : ""} onchange="${upd},'cloud',this.checked)"></div>
    <div class="field"><label>unclear</label><input type="checkbox" ${tpl.unclear ? "checked" : ""} onchange="${upd},'unclear',this.checked)"></div>
    <div class="field"><label>reason</label><input type="text" value="${tpl.reason || ""}" onchange="${upd},'reason',this.value)"></div>
  `;

  if (tpl.value_map) html += renderTemplateValueMap(host, tplKey, tpl);
  if (tpl.options) html += renderTemplateOptions(host, tplKey, tpl);
  if (tpl.features) {
    html += `
      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>features (JSON)</label>
        <textarea class="json-area" rows="8"
          onchange="${updJson},'features',this.value)">${JSON.stringify(tpl.features, null, 2)}</textarea>
      </div>
    `;
  }

  return html;
}