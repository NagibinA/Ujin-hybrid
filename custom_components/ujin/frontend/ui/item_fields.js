// ui/item_fields.js
import {
  CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES, SEC_TO_DOMAIN, TYPE_FIELDS,
  deviceClassesForType, isDeviceClassAllowed
} from "./constants.js";
import { esc, renderSelect, getTranslation, collectKnownSignals, renderRefKey, mergedFields } from "./helpers.js";

const ROLES = ["entity", "key"];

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
      <label title="value_map">Соответствие значений</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addValueMapEntry('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${callTarget})">+ значение</button>
        <div class="hint">Например: 1 → «Включено», 0 → «Выключено»</div>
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
        <input class="kv-key" type="text" value="${esc(val)}" placeholder="значение"
          onchange="this.getRootNode().host.updateOptionField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi},'value',this.value)">
        <input class="kv-val" type="text" value="${esc(label)}" placeholder="подпись"
          onchange="this.getRootNode().host.updateOptionField('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi},'label',this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteOption('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs},${oi})">✕</button>
      </div>
    `;
  });
  return `
    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label title="options">Варианты выбора</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addOption('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},${targetArgs})">+ вариант</button>
        <div class="hint">Например: значение 0 → «Выключено», 1 → «Включено»</div>
      </div>
    </div>
  `;
}

function renderRefInline(host, devKey, containerType, versionId, sec, index, refName, field, current, knownList) {
  const cur = current === undefined || current === null ? "" : String(current);
  const upd = refName
    ? `this.getRootNode().host.updateTemplate('${refName}'`
    : `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;
  const select = renderRefKey(host, field, cur, knownList, `${upd},'${field}',this.value)`);

  const labels = {
    enabled_by: "Включается по",
    inverted_by: "Инвертируется по",
    brightness_max_key: "Ключ макс. яркости",
    alarm_key: "Ключ тревоги",
    position_signal: "Сигнал позиции",
    tilt_signal: "Сигнал наклона",
  };
  const label = labels[field] || field;

  return `
    <div class="field"><label title="${field}">${esc(label)}</label>
      ${select}
      <input type="text" value="${esc(cur)}" placeholder="или вручную"
        onchange="${upd},'${field}',this.value)" style="max-width:130px;">
    </div>
  `;
}

export function renderStandardFields(host, devKey, containerType, versionId, sec, index, item, refName) {
  const name = item.name || "";
  const nameKey = item.name_key || "";
  const type = item.type || SEC_TO_DOMAIN[sec] || "sensor";
  const customFields = Array.isArray(item.fields) && item.fields.length ? item.fields : null;
  const fields = customFields || mergedFields(TYPE_FIELDS[type] || TYPE_FIELDS.sensor, item);
  const has = (f) => fields.includes(f);

  const domain = SEC_TO_DOMAIN[sec] || sec;
  const translation = getTranslation(host, domain, nameKey);
  const knownList = collectKnownSignals(host.manifest);

  const useTpl = !!refName;
  const upd = useTpl
    ? `this.getRootNode().host.updateTemplate('${refName}'`
    : `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

  const iconKey = useTpl ? refName : `${devKey}|${containerType}|${versionId || ""}|${sec}|${index}`;

  const syncPicker = `(() => {
    const f = this.closest('.field');
    const pk = f && f.previousElementSibling ? f.previousElementSibling.querySelector('ha-icon-picker') : null;
    if (pk) {
      pk.value = this.value;
      pk.setAttribute('value', this.value);
      pk._ujinLastVal = this.value;
    }
  })()`;
  const syncTplUi = useTpl ? `this.getRootNode().host._syncIconUi('template','${refName}',this.value);` : "";

  const note = useTpl
    ? `<div class="hint" style="margin-bottom:6px;color:#b7791f;">Редактируется шаблон <b>${refName}</b> (изменится во всех устройствах). Перевод — в секции «Шаблоны».</div>`
    : "";

  const translationHtml = nameKey
    ? (translation
        ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${esc(translation)}</span>`
        : `<span class="hint" style="margin-left:8px;color:#b7791f;">нет перевода</span>`)
    : `<span class="hint" style="margin-left:8px;color:#5c6b7a;">ключ перевода не задан</span>`;

  const catOptions = (type === "sensor") ? CATEGORIES.filter(c => c !== "config") : CATEGORIES;
  const catResetBtn = (type === "sensor" && (item.category || "") === "config")
    ? `<button class="small danger" style="margin-left:6px;"
        onclick="${upd},'category','main'); this.getRootNode().host.renderAll()">
        конфиг у сенсора — сбросить в main</button>`
    : "";

  const dcAllowed = deviceClassesForType(type);
  const dcCur = String(item.device_class || "").toLowerCase();
  const dcOk = isDeviceClassAllowed(type, dcCur);
  const dcOptions = dcAllowed.slice();
  if (dcCur && !dcOk) dcOptions.push(dcCur);
  const dcWarn = (dcCur && !dcOk)
    ? `<span class="hint" style="margin-left:6px;color:#c0392b;">класс «${esc(dcCur)}» не для типа ${esc(type)} — будет сброшен</span>`
    : "";

  let html = note + `
    <div class="field"><label title="signal">Сигнал</label>
      <input type="text" value="${esc(item.signal || "")}" placeholder="например, term"
        onchange="${upd},'signal',this.value)">
    </div>
    <div class="field"><label title="role">Роль: ключ</label>
      ${renderSelect(ROLES, item.role || "entity", `${upd},'role',this.value)`)}
    </div>
    <div class="field"><label title="name">Название</label>
      <input type="text" value="${esc(name)}" placeholder="Пусто = использовать перевод" onchange="${upd},'name',this.value)">
    </div>
    <div class="field"><label title="name_key">Ключ перевода</label>
      <input type="text" value="${esc(nameKey)}" onchange="${upd},'name_key',this.value)">
      ${translationHtml}
    </div>
    <div class="field"><label title="category">Категория</label>${renderSelect(catOptions, item.category, `${upd},'category',this.value)`)}${catResetBtn}</div>
    <div class="field"><label title="icon">Иконка</label>
      <div style="flex:1;min-width:0;">
        <ha-icon-picker
          data-icon-kind="${useTpl ? "template" : "item"}"
          data-icon-key="${esc(iconKey)}"
          value="${esc(item.icon || "")}"></ha-icon-picker>
      </div>
    </div>
    <div class="field"><label title="icon">Иконка (вручную)</label>
      <input type="text" value="${esc(item.icon || "")}" placeholder="mdi:..."
        onchange="${upd},'icon',this.value);${syncTplUi}${syncPicker}">
    </div>
  `;

  if (has("device_class")) html += `<div class="field"><label title="device_class">Класс устройства</label>${renderSelect(dcOptions, item.device_class ? String(item.device_class).toLowerCase() : "", `${upd},'device_class',this.value)`)}${dcWarn}</div>`;
  if (has("unit")) html += `<div class="field"><label title="unit">Единица измерения</label>${renderSelect(UNITS, item.unit, `${upd},'unit',this.value)`)}</div>`;
  if (has("state_class")) html += `<div class="field"><label title="state_class">Класс состояния</label>${renderSelect(STATE_CLASSES, item.state_class, `${upd},'state_class',this.value)`)}</div>`;

  if (has("value_map") && (sec === "sensors" || sec === "binary_sensors")) {
    html += renderValueMap(host, devKey, containerType, versionId, sec, index, refName, item.value_map);
  }
  if (has("options") && sec === "selects") {
    html += renderOptions(host, devKey, containerType, versionId, sec, index, refName, item.options);
  }

  if (has("enabled_by")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "enabled_by", item.enabled_by, knownList);
  if (has("inverted_by")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "inverted_by", item.inverted_by, knownList);
  if (has("brightness_max_key")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "brightness_max_key", item.brightness_max_key, knownList);
  if (has("alarm_key")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "alarm_key", item.alarm_key, knownList);

  // --- cover: позиция и наклон ---
  if (has("position_signal")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "position_signal", item.position_signal, knownList);
  if (has("position_max")) html += `
    <div class="field"><label title="position_max">position_max</label>
      <input type="number" value="${esc(item.position_max ?? "")}" placeholder="например, 100"
        onchange="${upd},'position_max', this.value === '' ? '' : Number(this.value))">
    </div>
  `;
  if (has("tilt_signal")) html += renderRefInline(host, devKey, containerType, versionId, sec, index, refName, "tilt_signal", item.tilt_signal, knownList);
  if (has("tilt_max")) html += `
    <div class="field"><label title="tilt_max">tilt_max</label>
      <input type="number" value="${esc(item.tilt_max ?? "")}" placeholder="например, 100"
        onchange="${upd},'tilt_max', this.value === '' ? '' : Number(this.value))">
    </div>
  `;

  if (has("text")) html += `<div class="field"><label title="text">Текст</label><input type="checkbox" ${item.text ? "checked" : ""} onchange="${upd},'text',this.checked)"></div>`;
  if (has("timestamp")) html += `<div class="field"><label title="timestamp">Время (timestamp)</label><input type="checkbox" ${item.timestamp ? "checked" : ""} onchange="${upd},'timestamp',this.checked)"></div>`;
  if (has("utc")) html += `
    <div class="field"><label title="utc">Смещение UTC</label>
      <input type="text" value="${esc(item.utc ?? "")}" placeholder="ключ или минуты (time-utc или 180)"
        onchange="${upd},'utc', (() => { const v = this.value.trim(); if (v === '') return ''; if (/^[a-zA-Z_]/.test(v)) return v; const n = Number(v); return isNaN(n) ? v : n; })())">
    </div>
  `;
  if (has("reset_after") && sec === "binary_sensors") html += `
    <div class="field"><label title="reset_after">Импульс, мс</label>
      <input type="number" step="1" min="0" value="${item.reset_after ?? ""}" placeholder="например, 500"
        onchange="${upd},'reset_after', this.value === '' ? '' : Math.round(Number(this.value)))">
    </div>
  `;
  if (has("cloud")) html += `<div class="field"><label title="cloud">Облако</label><input type="checkbox" ${item.cloud ? "checked" : ""} onchange="${upd},'cloud',this.checked)"></div>`;
  html += `<div class="field"><label title="disabled">Не создавать сущность</label><input type="checkbox" ${item.disabled ? "checked" : ""} onchange="${upd},'disabled',this.checked)"></div>`;

  return html;
}