// ui/item_fields.js
import { CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES, SEC_TO_DOMAIN } from "./constants.js";
import { esc, renderSelect, getTranslation } from "./helpers.js";

function renderValueMap(host, devKey, containerType, versionId, sec, index, refName, vm) {
  const map = (vm && typeof vm === "object") ? vm : {};
  const keys = Object.keys(map);
  const callTarget = refName
    ? `'${refName}'`
    : `'${devKey}','${containerType}','${versionId || ""}','${sec}',${index},null`;

  let rows = "";
  for (const k of keys) {
    rows += `
      <div class="kv-row">
        <input class="kv-key" type="text" value="${esc(k)}"
          onchange="this.getRootNode().host.updateValueMapField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${callTarget},'${esc(k)}',this.value,this.nextElementSibling.value)">
        <input class="kv-val" type="text" value="${esc(map[k])}"
          onchange="this.getRootNode().host.updateValueMapField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${callTarget},'${esc(k)}',this.previousElementSibling.value,this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteValueMapEntry('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${callTarget},'${esc(k)}')">✕</button>
      </div>
    `;
  }

  return `
    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>value_map</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addValueMapEntry('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${callTarget})">+ значение</button>
      </div>
    </div>
  `;
}

function renderOptions(host, devKey, containerType, versionId, sec, index, refName, opts) {
  const list = Array.isArray(opts) ? opts : [];
  const targetArgs = refName
    ? `'${refName}'`
    : `'${devKey}','${containerType}','${versionId || ""}','${sec}',${index},null`;

  let rows = "";
  list.forEach((o, oi) => {
    const val = o && o.value !== undefined ? o.value : "";
    const label = o && o.label !== undefined ? o.label : "";
    rows += `
      <div class="kv-row">
        <input class="kv-key" type="text" value="${esc(val)}" placeholder="value"
          onchange="this.getRootNode().host.updateOptionField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi},'value',this.value)">
        <input class="kv-val" type="text" value="${esc(label)}" placeholder="label"
          onchange="this.getRootNode().host.updateOptionField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi},'label',this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteOption('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi})">✕</button>
      </div>
    `;
  });

  return `
    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>options</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addOption('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs})">+ вариант</button>
      </div>
    </div>
  `;
}

export function renderStandardFields(host, devKey, containerType, versionId, sec, index, item, refName) {
  const name = item.name || "";
  const nameKey = item.name_key || "";
  const domain = SEC_TO_DOMAIN[sec] || sec;
  const translation = getTranslation(host, domain, nameKey);

  const useTpl = !!refName;
  const upd = useTpl
    ? `this.getRootNode().host.updateTemplate('${refName}'`
    : `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

  const note = useTpl
    ? `<div class="hint" style="margin-bottom:6px;color:#b7791f;">Редактируется шаблон <b>${refName}</b> (изменится во всех устройствах). Перевод — в секции «Шаблоны».</div>`
    : "";

  const translationHtml = nameKey
    ? (translation
        ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${translation}</span>`
        : `<span class="hint" style="margin-left:8px;color:#b7791f;">нет перевода</span>`)
    : `<span class="hint" style="margin-left:8px;color:#5c6b7a;">name_key не задан</span>`;

  let html = note + `
    <div class="field"><label>signal</label>
      <input type="text" value="${item.signal || ""}" onchange="${upd},'signal',this.value)">
    </div>
    <div class="field"><label>name</label>
      <input type="text" value="${name}" placeholder="Пусто = использовать перевод" onchange="${upd},'name',this.value)">
    </div>
    <div class="field"><label>name_key</label>
      <input type="text" value="${nameKey}" onchange="${upd},'name_key',this.value)">
      ${translationHtml}
    </div>
    <div class="field"><label>category</label>${renderSelect(CATEGORIES, item.category, `${upd},'category',this.value)`)}</div>
    <div class="field"><label>icon</label>
      <div style="flex:1;min-width:0;">
        <ha-icon-picker value="${item.icon || ""}" onchange="${upd},'icon',this.value)"></ha-icon-picker>
      </div>
    </div>
    <div class="field"><label>device_class</label>${renderSelect(DEVICE_CLASSES, item.device_class, `${upd},'device_class',this.value)`)}</div>
    <div class="field"><label>unit</label>${renderSelect(UNITS, item.unit, `${upd},'unit',this.value)`)}</div>
    <div class="field"><label>state_class</label>${renderSelect(STATE_CLASSES, item.state_class, `${upd},'state_class',this.value)`)}</div>
    <div class="field"><label>text</label><input type="checkbox" ${item.text ? "checked" : ""} onchange="${upd},'text',this.checked)"></div>
    <div class="field"><label>cloud</label><input type="checkbox" ${item.cloud ? "checked" : ""} onchange="${upd},'cloud',this.checked)"></div>
  `;

  if (sec === "sensors" || sec === "binary_sensors") {
    html += renderValueMap(host, devKey, containerType, versionId, sec, index, refName, item.value_map);
  }
  if (sec === "selects") {
    html += renderOptions(host, devKey, containerType, versionId, sec, index, refName, item.options);
  }
  return html;
}