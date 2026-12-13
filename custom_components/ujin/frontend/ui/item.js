// ui/item.js
import { renderStandardFields } from "./item_fields.js";
import { renderClimateFields } from "./climate_fields.js";

export function renderItem(host, devKey, containerType, versionId, sec, index, item) {
  const itemId = `${devKey}_${containerType}_${versionId || ""}_${sec}_${index}`;
  const isOpen = host.openItems.has(itemId);
  
  let displayLabel = item.signal || "—";
  if (item.name) displayLabel = item.name;
  else if (item.name_key) displayLabel = item.name_key;

  // Выбираем набор полей в зависимости от секции
  let fieldsHtml = "";
  if (sec === "climate") {
    fieldsHtml = renderClimateFields(host, devKey, containerType, versionId, sec, index, item);
  } else {
    fieldsHtml = renderStandardFields(host, devKey, containerType, versionId, sec, index, item);
  }

  // Добавляем кнопку переноса
  const moveHtml = `
    <div class="field" style="margin-top: 10px; border-top: 1px dashed #d7dde3; padding-top: 6px;">
      <label>Перенос</label>
      <select onchange="this.getRootNode().host.moveItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},this.value)" style="flex:1;">
        <option value="">— куда перенести —</option>
        ${containerType === "ver" ? `<option value="base">в base</option>` : ""}
        ${Object.keys(host.manifest[devKey].versions || {}).filter(v => v !== versionId).map(v => 
          `<option value="ver:${v}">в версию ${v}</option>`
        ).join("")}
      </select>
    </div>
  `;

  return `
    <div class="item">
      <div class="item-head" onclick="this.getRootNode().host.toggleItem('${itemId}')">
        <span class="tri">${isOpen ? "▼" : "▶"}</span>
        <span class="sig">${displayLabel}</span>
        <span class="key">${item.signal || ""}</span>
      </div>
      <div class="item-body ${isOpen ? 'open' : ''}">
        ${fieldsHtml}
        ${moveHtml}
      </div>
    </div>
  `;
}