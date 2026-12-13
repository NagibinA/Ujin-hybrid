// ui/item_fields.js

export function renderStandardFields(host, devKey, containerType, versionId, sec, index, item) {
  const name = item.name || "";
  const nameKey = item.name_key || "";

  const secMap = {
    "sensors": "sensor",
    "switches": "switch",
    "binary_sensors": "binary_sensor",
    "lights": "light",
    "valves": "valve",
    "climate": "climate",
    "buttons": "button",
    "selects": "select"
  };
  const domain = secMap[sec] || sec;

  let translation = "";
  if (nameKey && host.translations && host.translations.entity) {
    const transNode = host.translations.entity[domain];
    if (transNode && transNode[nameKey] && transNode[nameKey].name) {
      translation = transNode[nameKey].name;
    }
  }

  // Префикс для вызова updateItem
  const upd = `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

  let html = `
    <div class="field">
      <label>signal</label>
      <input type="text" value="${item.signal || ""}" onchange="${upd},'signal',this.value)">
    </div>
    <div class="field">
      <label>name (жесткое)</label>
      <input type="text" value="${name}" placeholder="Пусто = использовать перевод" onchange="${upd},'name',this.value)">
    </div>
    <div class="field">
      <label>name_key (перевод)</label>
      <input type="text" value="${nameKey}" onchange="${upd},'name_key',this.value)">
      ${translation ? `<span class="hint" style="margin-left: 8px; color: #2e7d32;">→ ${translation}</span>` : `<span class="hint" style="margin-left: 8px; color: #b7791f;">нет перевода</span>`}
    </div>
    <div class="field">
      <label>Перевод</label>
      <input type="text" value="${translation}" placeholder="Введите перевод для ${nameKey}"
        onchange="this.getRootNode().host.updateTranslation('${domain}', '${nameKey}', this.value)">
    </div>
    <div class="field">
      <label>text (текст)</label>
      <input type="checkbox" ${item.text ? "checked" : ""} onchange="${upd},'text',this.checked)">
    </div>
  `;

  if (sec === "sensors" || sec === "binary_sensors") {
    const vm = item.value_map || {};
    const vmText = JSON.stringify(vm, null, 2);
    html += `
      <div class="field" style="flex-direction: column; align-items: flex-start;">
        <label>value_map (JSON)</label>
        <textarea style="width: 100%; height: 60px; font-family: monospace;" 
          onchange="this.getRootNode().host.updateItemJson('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'value_map',this.value)">${vmText}</textarea>
      </div>
    `;
  }

  if (sec === "selects") {
    const opts = item.options || [];
    const optsText = JSON.stringify(opts, null, 2);
    html += `
      <div class="field" style="flex-direction: column; align-items: flex-start;">
        <label>options (JSON)</label>
        <textarea style="width: 100%; height: 80px; font-family: monospace;" 
          onchange="this.getRootNode().host.updateItemJson('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'options',this.value)">${optsText}</textarea>
      </div>
    `;
  }

  return html;
}