// ui/item.js
import { renderStandardFields } from "./item_fields.js";
import { renderClimateFields } from "./climate_fields.js";

export function renderItem(host, devKey, containerType, versionId, sec, index, item) {
  const itemId = `${devKey}_${containerType}_${versionId || ""}_${sec}_${index}`;
  const isOpen = host.openItems.has(itemId);

  const isRef = typeof item === "string";
  const refName = isRef ? item : null;
  const tpl = isRef ? (host.manifest._templates && host.manifest._templates[item]) || null : item;

  if (isRef && !tpl) {
    return `
      <div class="item">
        <div class="item-head">
          <span class="sig err">${refName}</span>
          <span class="key">шаблон не найден</span>
          <span class="actions">
            <button class="small danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteRef('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">✕</button>
          </span>
        </div>
      </div>
    `;
  }

  const obj = tpl || {};
  const displayLabel = obj.name || obj.name_key || (isRef ? refName : obj.signal) || "—";
  const sig = obj.signal || (isRef ? refName : "—");
  const unclearBadge = obj.unclear ? `<span class="badge unclear">unclear</span>` : "";
  const tplBadge = isRef ? `<span class="badge">${refName}</span>` : "";

  let fieldsHtml = "";
  if (isRef) {
    fieldsHtml = sec === "climate"
      ? renderClimateFields(host, devKey, containerType, versionId, sec, index, obj, refName)
      : renderStandardFields(host, devKey, containerType, versionId, sec, index, obj, refName);
  } else {
    fieldsHtml = `
      <div class="field"><label>signal</label>
        <input type="text" value="${obj.signal || ""}"
          onchange="this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'signal',this.value)">
      </div>
      <div class="field"><label>reason</label>
        <input type="text" value="${obj.reason || ""}"
          onchange="this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'reason',this.value)">
      </div>
    `;
  }

  const moveHtml = `
    <div class="field" style="margin-top:10px;border-top:1px dashed #d7dde3;padding-top:6px;">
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

  let promoteHtml = "";
  if (sec === "unclear" && isRef) {
    const targetSections = ["sensors", "switches", "binary_sensors", "numbers", "climate", "selects", "buttons", "lights", "valves", "texts", "covers", "meters"];
    promoteHtml = `
      <div class="field" style="margin-top:10px;border-top:1px dashed #d7dde3;padding-top:6px;">
        <label>Повысить в</label>
        <select onchange="this.getRootNode().host.promoteItem('${devKey}','${containerType}','${versionId || ""}',${index},this.value)" style="flex:1;">
          <option value="">— выберите секцию —</option>
          ${targetSections.map(s => `<option value="${s}">${s}</option>`).join("")}
        </select>
      </div>
    `;
  } else if (sec !== "unclear" && isRef) {
    promoteHtml = `
      <div class="field" style="margin-top:10px;border-top:1px dashed #d7dde3;padding-top:6px;">
        <label>Понизить</label>
        <button class="small" onclick="this.getRootNode().host.demoteItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">→ в unclear</button>
      </div>
    `;
  }

  return `
    <div class="item">
      <div class="item-head" onclick="this.getRootNode().host.toggleItem('${itemId}')">
        <span class="tri">${isOpen ? "▼" : "▶"}</span>
        <span class="sig">${displayLabel}</span>
        <span class="key">${sig}</span>
        ${tplBadge}
        ${unclearBadge}
        <span class="actions">
          <button class="small danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteRef('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">✕</button>
        </span>
      </div>
      <div class="item-body ${isOpen ? "open" : ""}">
        ${fieldsHtml}
        ${moveHtml}
        ${promoteHtml}
      </div>
    </div>
  `;
}