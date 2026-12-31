// ui/templates.js
import {
  TYPES, CATEGORIES, DEVICE_CLASSES, UNITS, STATE_CLASSES, TYPE_TO_DOMAIN, TYPE_FIELDS,
  deviceClassesForType, isDeviceClassAllowed
} from "./constants.js";
import { esc, renderSelect, getTranslation, collectKnownSignals, renderRefKey, mergedFields } from "./helpers.js";
import { renderClimateFeatures } from "./climate_features.js";

const ALL_FIELDS = [
  "signal", "name", "name_key", "category", "icon",
  "device_class", "unit", "state_class",
  "value_map", "options", "features",
  "min", "max", "step",
  "text", "timestamp", "utc", "reset_after",
  "enabled_by", "inverted_by",
  "brightness_max_key", "alarm_key",
  "position_signal", "position_max", "tilt_signal", "tilt_max",
  "cloud", "disabled", "reason",
];

export function renderTemplates(host) {
  const templates = (host.manifest && host.manifest._templates) || {};
  const keys = Object.keys(templates);
  const collapsed = host.templatesCollapsed;

  const head = `
    <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleTemplatesCollapsed()">
      <span class="tri">${collapsed ? "▶" : "▼"}</span>
      <b>Шаблоны</b>
      <span class="key">${keys.length}</span>
      <button class="ui-filter-btn primary" onclick="event.stopPropagation(); this.getRootNode().host.addTemplate()">создать шаблон</button>
      <button class="ui-filter-btn" onclick="event.stopPropagation(); this.getRootNode().host.openTemplateExport()">выгрузить</button>
      <button class="ui-filter-btn" onclick="event.stopPropagation(); this.getRootNode().host.openTemplateImport()">загрузить из файла</button>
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

  const typeOptions = ["", ...TYPES];
  const typeSel = renderSelect(
    typeOptions,
    host.templateTypeFilter || "",
    `this.getRootNode().host._tplFilterInput(this.value)`
  );
  const onlyUnusedBtnClass = host.templateOnlyUnused ? "primary" : "";
  const onlyBadDcBtnClass = host.templateOnlyBadDc ? "primary" : "";

  return `
    <div class="card">
      ${head}
      <div class="dev-body">
        <div class="ui-filter-row">
          <input class="ui-filter-input" type="text"
            placeholder="Поиск по ключу / signal / типу / названию..."
            value="${esc(host.templateSearch || "")}"
            oninput="this.getRootNode().host._tplSearchInput(this.value)">
          <div class="ui-filter-select">${typeSel}</div>
          <button id="tpl-only-unused-btn" class="ui-filter-btn ${onlyUnusedBtnClass}" title="Только неиспользуемые (usage=0)"
            onclick="this.getRootNode().host._tplToggleOnlyUnused()">неиспользуемые</button>
          <button id="tpl-only-bad-dc-btn" class="ui-filter-btn ${onlyBadDcBtnClass}" title="Только с несовместимым device_class"
            onclick="this.getRootNode().host._tplToggleOnlyBadDc()">несовместимый класс</button>
          <button id="tpl-reset-filters-btn" class="ui-filter-btn" onclick="this.getRootNode().host._tplResetFilters()">сбросить фильтры</button>
        </div>
        <div class="scroll-block" id="templates-list">
          ${host._renderTemplateItems()}
        </div>
      </div>
    </div>
  `;
}

export function renderTemplateFields(host, tplKey, tpl) {
  return _renderTemplateFields(host, tplKey, tpl);
}

function _renderTemplateFields(host, tplKey, tpl) {
  const upd = `this.getRootNode().host.updateTemplate('${tplKey}'`;
  const name = tpl.name || "";
  const nameKey = tpl.name_key || "";
  const domain = TYPE_TO_DOMAIN[tpl.type] || tpl.type || "";
  const translationRu = getTranslation(host, domain, nameKey, "ru");
  const translationEn = getTranslation(host, domain, nameKey, "en");
  const knownList = collectKnownSignals(host.manifest);
  const type = tpl.type || "sensor";

  const customFields = Array.isArray(tpl.fields) && tpl.fields.length ? tpl.fields : null;
  const effectiveFields = customFields || mergedFields(TYPE_FIELDS[type] || TYPE_FIELDS.sensor, tpl);
  const has = (f) => effectiveFields.includes(f);

  let fieldsHtml = renderTemplateFieldsSelector(host, tplKey, tpl, effectiveFields);

  const catOptions = (type === "sensor") ? CATEGORIES.filter(c => c !== "config") : CATEGORIES;
  const catResetBtn = (type === "sensor" && (tpl.category || "") === "config")
    ? `<button class="small danger" style="margin-left:6px;"
        onclick="this.getRootNode().host.updateTemplate('${tplKey}','category','main'); this.getRootNode().host.renderTemplates()">
        конфиг у сенсора — сбросить в main</button>`
    : "";

  const dcAllowed = deviceClassesForType(type);
  const dcCur = String(tpl.device_class || "").toLowerCase();
  const dcOk = isDeviceClassAllowed(type, dcCur);
  const dcOptions = dcAllowed.slice();
  if (dcCur && !dcOk) dcOptions.push(dcCur);
  const dcWarn = (dcCur && !dcOk)
    ? `<span class="hint" style="margin-left:6px;color:#c0392b;">класс «${esc(dcCur)}» не для типа ${esc(type)} — будет сброшен</span>`
    : "";

  fieldsHtml += `
    <div class="field"><label title="ключ шаблона">Ключ шаблона</label>
      <input type="text" value="${esc(tplKey)}"
        onchange="this.getRootNode().host.renameTemplate('${tplKey}', this.value)">
    </div>
    <div class="field"><label title="type">Тип</label>${renderSelect(TYPES, tpl.type, `${upd},'type',this.value); this.getRootNode().host.renderTemplates()`)}</div>
    <div class="field"><label title="role">Роль: ключ</label>
      <input type="checkbox" ${tpl.role === "key" ? "checked" : ""}
        onchange="${upd},'role', this.checked ? 'key' : 'entity')">
    </div>
    <div class="field"><label title="signal">Сигнал</label><input type="text" value="${esc(tpl.signal || "")}" onchange="${upd},'signal',this.value)"></div>
    <div class="field"><label title="name">Название</label><input type="text" value="${esc(name)}" onchange="${upd},'name',this.value)"></div>
    <div class="field"><label title="name_key">Ключ перевода</label><input type="text" value="${esc(nameKey)}" onchange="${upd},'name_key',this.value)"></div>
    <div class="field">
      <label title="перевод по name_key (ru)">Перевод (ru)</label>
      ${
        nameKey
          ? `<input type="text" value="${esc(translationRu)}" placeholder="Введите перевод для ${esc(domain)}.${esc(nameKey)}"
              onchange="this.getRootNode().host.updateTranslation('${esc(domain)}', '${esc(nameKey)}', this.value, 'ru')">
             ${translationRu ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${esc(translationRu)}</span>` : `<span class="hint" style="margin-left:8px;color:#b7791f;">нет перевода</span>`}`
          : `<span class="hint" style="color:#b7791f;">сначала задайте ключ перевода</span>`
      }
    </div>
    <div class="field">
      <label title="перевод по name_key (en)">English translation</label>
      ${
        nameKey
          ? `<input type="text" value="${esc(translationEn)}" placeholder="Enter English name for ${esc(domain)}.${esc(nameKey)}"
              onchange="this.getRootNode().host.updateTranslation('${esc(domain)}', '${esc(nameKey)}', this.value, 'en')">
             ${translationEn ? `<span class="hint" style="margin-left:8px;color:#2e7d32;">→ ${esc(translationEn)}</span>` : `<span class="hint" style="margin-left:8px;color:#b7791f;">no translation</span>`}`
          : `<span class="hint" style="color:#b7791f;">set name_key first</span>`
      }
    </div>
    <div class="field"><label title="category">Категория</label>${renderSelect(catOptions, tpl.category, `${upd},'category',this.value)`)}${catResetBtn}</div>
    <div class="field">
      <label title="icon">Иконка</label>
      <div style="flex:1; min-width:0;">
        <ha-icon-picker
          data-icon-kind="template"
          data-icon-key="${esc(tplKey)}"
          value="${esc(tpl.icon || "")}"></ha-icon-picker>
      </div>
    </div>
    <div class="field">
      <label title="icon">Иконка (вручную)</label>
      <input type="text" value="${esc(tpl.icon || "")}" placeholder="mdi:..."
        data-icon-manual-kind="template"
        data-icon-manual-key="${esc(tplKey)}"
        onchange="${upd},'icon',this.value); this.getRootNode().host._syncIconUi('template','${esc(tplKey)}',this.value)">
    </div>
  `;

  if (has("device_class")) fieldsHtml += `<div class="field"><label title="device_class">Класс устройства</label>${renderSelect(dcOptions, tpl.device_class ? String(tpl.device_class).toLowerCase() : "", `${upd},'device_class',this.value)`)}${dcWarn}</div>`;
  if (has("unit")) fieldsHtml += `<div class="field"><label title="unit">Единица измерения</label>${renderSelect(UNITS, tpl.unit, `${upd},'unit',this.value)`)}</div>`;
  if (has("state_class")) fieldsHtml += `<div class="field"><label title="state_class">Класс состояния</label>${renderSelect(STATE_CLASSES, tpl.state_class, `${upd},'state_class',this.value)`)}</div>`;

  if (has("min")) fieldsHtml += `
    <div class="field"><label title="min">min</label>
      <input type="number" value="${esc(tpl.min ?? "")}"
        onchange="${upd},'min', this.value === '' ? '' : Number(this.value))">
    </div>
  `;
  if (has("max")) fieldsHtml += `
    <div class="field"><label title="max">max</label>
      <input type="number" value="${esc(tpl.max ?? "")}"
        onchange="${upd},'max', this.value === '' ? '' : Number(this.value))">
    </div>
  `;
  if (has("step")) fieldsHtml += `
    <div class="field"><label title="step">step</label>
      <input type="number" value="${esc(tpl.step ?? "")}"
        onchange="${upd},'step', this.value === '' ? '' : Number(this.value))">
    </div>
  `;

  if (has("value_map")) fieldsHtml += renderTemplateValueMap(host, tplKey, tpl);
  if (has("options")) fieldsHtml += renderTemplateOptions(host, tplKey, tpl);
  if (has("features")) fieldsHtml += renderClimateFeatures(host, null, null, null, null, null, tplKey, tpl.features || {});

  if (has("enabled_by")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "enabled_by", tpl.enabled_by, knownList);
  if (has("inverted_by")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "inverted_by", tpl.inverted_by, knownList);
  if (has("brightness_max_key")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "brightness_max_key", tpl.brightness_max_key, knownList);
  if (has("alarm_key")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "alarm_key", tpl.alarm_key, knownList);

  if (has("position_signal")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "position_signal", tpl.position_signal, knownList);
  if (has("position_max")) fieldsHtml += `
    <div class="field"><label title="position_max">position_max</label>
      <input type="number" value="${esc(tpl.position_max ?? "")}"
        onchange="${upd},'position_max', this.value === '' ? '' : Number(this.value))">
    </div>
  `;
  if (has("tilt_signal")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "tilt_signal", tpl.tilt_signal, knownList);
  if (has("tilt_max")) fieldsHtml += `
    <div class="field"><label title="tilt_max">tilt_max</label>
      <input type="number" value="${esc(tpl.tilt_max ?? "")}"
        onchange="${upd},'tilt_max', this.value === '' ? '' : Number(this.value))">
    </div>
  `;

  if (has("text")) fieldsHtml += `<div class="field"><label title="text">Текст</label><input type="checkbox" ${tpl.text ? "checked" : ""} onchange="${upd},'text',this.checked)"></div>`;
  if (has("timestamp")) fieldsHtml += `<div class="field"><label title="timestamp">Время (timestamp)</label><input type="checkbox" ${tpl.timestamp ? "checked" : ""} onchange="${upd},'timestamp',this.checked)"></div>`;
  if (has("utc")) fieldsHtml += renderTemplateRefSelect(host, tplKey, "utc", tpl.utc, knownList);
  if (has("reset_after")) fieldsHtml += `
    <div class="field"><label title="reset_after">Импульс, мс</label>
      <input type="number" step="1" min="0" value="${tpl.reset_after ?? ""}"
        onchange="${upd},'reset_after', this.value === '' ? '' : Math.round(Number(this.value)))">
    </div>
  `;
  if (has("cloud")) fieldsHtml += `<div class="field"><label title="cloud">Облако</label><input type="checkbox" ${tpl.cloud ? "checked" : ""} onchange="${upd},'cloud',this.checked)"></div>`;
  fieldsHtml += `<div class="field"><label title="disabled">Не создавать сущность</label><input type="checkbox" ${tpl.disabled ? "checked" : ""} onchange="${upd},'disabled',this.checked)"></div>`;
  fieldsHtml += `<div class="field"><label title="reason">Причина</label><input type="text" value="${esc(tpl.reason || "")}" onchange="${upd},'reason',this.value)"></div>`;

  const jsonText = JSON.stringify(tpl, null, 2);
  return `
    <div class="tpl-split">
      <div class="tpl-fields">${fieldsHtml}</div>
      <div class="tpl-json">
        <div class="meta-title">JSON шаблона</div>
        <textarea class="json-area" rows="16" data-json-key="${esc(tplKey)}"
          onchange="this.getRootNode().host.applyTemplateJson('${tplKey}', this.value)">${esc(jsonText)}</textarea>
        <button class="small"
          onclick="this.getRootNode().host.applyTemplateJson('${tplKey}', this.closest('.tpl-json').querySelector('textarea').value)">Применить JSON</button>
        <button class="small"
          onclick="(() => { const ta = this.closest('.tpl-json').querySelector('textarea'); try { ta.value = JSON.stringify(JSON.parse(ta.value), null, 2); } catch (e) { alert('Ошибка в JSON: ' + e.message); } })()">Форматировать JSON</button>
      </div>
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
      <label title="value_map">Соответствие значений</label>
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
        <input class="kv-key" type="text" value="${esc(val)}" placeholder="значение"
          onchange="this.getRootNode().host.updateOptionField(null,null,null,null,null,'${tplKey}',${oi},'value',this.value)">
        <input class="kv-val" type="text" value="${esc(label)}" placeholder="подпись"
          onchange="this.getRootNode().host.updateOptionField(null,null,null,null,null,'${tplKey}',${oi},'label',this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteOption(null,null,null,null,null,'${tplKey}',${oi})">✕</button>
      </div>
    `;
  });
  return `
    <div class="field" style="flex-direction: column; align-items: flex-start;">
      <label title="options">Варианты выбора</label>
      <div style="width:100%;">
        ${rows || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addOption(null,null,null,null,null,'${tplKey}')">+ вариант</button>
      </div>
    </div>
  `;
}

function renderTemplateRefSelect(host, tplKey, field, current, knownList) {
  const upd = `this.getRootNode().host.updateTemplate('${tplKey}'`;
  const cur = current === undefined || current === null ? "" : String(current);
  const select = renderRefKey(host, field, cur, knownList, `${upd},'${field}',this.value)`);

  const labels = {
    enabled_by: "Включается по",
    inverted_by: "Инвертируется по",
    brightness_max_key: "Ключ макс. яркости",
    alarm_key: "Ключ тревоги",
    utc: "Смещение UTC",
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

function renderTemplateFieldsSelector(host, tplKey, tpl, effectiveFields) {
  const type = tpl.type || "sensor";
  const typeFields = TYPE_FIELDS[type] || TYPE_FIELDS.sensor || [];
  const active = new Set(effectiveFields || []);
  const showAll = host.showAllTemplateFields && host.showAllTemplateFields.has(tplKey);

  const hiddenActive = ALL_FIELDS.filter(f => !typeFields.includes(f) && active.has(f));
  const hiddenActiveHint = hiddenActive.length
    ? `<div class="hint" style="margin-top:4px;color:#b7791f;">Включены нестандартные поля: ${hiddenActive.map(esc).join(", ")}</div>`
    : "";

  let chipsHtml = "";
  if (showAll) {
    const chips = ALL_FIELDS.map((f) => {
      const on = active.has(f);
      return `
        <button class="small ${on ? "primary" : ""}" style="margin:2px;"
          onclick="this.getRootNode().host.toggleTemplateField('${esc(tplKey)}','${esc(f)}')">
          ${on ? "✓ " : ""}${esc(f)}
        </button>
      `;
    }).join("");
    chipsHtml = `
      <div style="margin-top:6px;">
        <div class="tpl-group-title">Поля шаблона</div>
        <div style="display:flex; flex-wrap:wrap; gap:2px;">${chips}</div>
      </div>
    `;
  }

  return `
    <div class="tpl-group">
      <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
        <button class="small" onclick="this.getRootNode().host.toggleAllTemplateFields('${esc(tplKey)}')">
          ${showAll ? "скрыть остальные поля" : "показать все поля"}
        </button>
        <button class="small" onclick="this.getRootNode().host.resetTemplateFields('${esc(tplKey)}')">
          сбросить к типу
        </button>
      </div>
      ${chipsHtml}
      ${hiddenActiveHint}
    </div>
  `;
}