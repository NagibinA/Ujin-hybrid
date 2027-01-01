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
            <button class="item-ctrl danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteRef('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">✕</button>
          </span>
        </div>
      </div>
    `;
  }

  const obj = tpl || {};
  const displayLabel = obj.name || obj.name_key || (isRef ? refName : obj.signal) || "—";
  const sig = obj.signal || (isRef ? refName : "—");
  const disabledBadge = obj.disabled ? `<span class="badge unclear">disabled</span>` : "";
  const tplBadge = isRef ? `<span class="badge">${refName}</span>` : "";

  const versions = Object.keys(host.manifest[devKey].versions || {});
  const currentTarget = (containerType === "base") ? "base" : `ver:${versionId}`;

  const moveCopyOptions = [];
  const targets = [["base", "base"]];
  for (const v of versions) targets.push([`ver:${v}`, `версия ${v}`]);
  for (const [val, label] of targets) {
    if (val === currentTarget) continue;
    moveCopyOptions.push(`<option value="move:${val}">перенести → ${label}</option>`);
    moveCopyOptions.push(`<option value="copy:${val}">копировать → ${label}</option>`);
  }

  const moveCopySelect = moveCopyOptions.length
    ? `
      <select class="item-ctrl" style="max-width:190px;"
        onchange="this.getRootNode().host._itemMoveOrCopy('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},this.value); this.value='';">
        <option value="">— перенести / копировать —</option>
        ${moveCopyOptions.join("")}
      </select>
    `
    : "";

  const moveHtml = `
    <div class="field" style="margin-top:10px;border-top:1px dashed #d7dde3;padding-top:6px;">
      <label>Перенос</label>
      <select onchange="this.getRootNode().host.moveItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},this.value)" style="flex:1;">
        <option value="">— куда перенести —</option>
        ${containerType === "ver" ? `<option value="base">в base</option>` : ""}
        ${versions.filter(v => v !== versionId).map(v =>
          `<option value="ver:${v}">в версию ${v}</option>`
        ).join("")}
      </select>
    </div>
  `;

  if (isRef) {
    return `
      <div class="item">
        <div class="item-head" style="cursor:default;">
          <span class="sig">${displayLabel}</span>
          <span class="key">${sig}</span>
          ${tplBadge}
          ${disabledBadge}
          <span class="actions">
            ${moveCopySelect}
            <button class="item-ctrl primary" title="Открыть шаблон на вкладке «Шаблоны»"
              onclick="event.stopPropagation(); this.getRootNode().host.openTemplateFromDevice('${refName}')">
              → открыть шаблон
            </button>
            <button class="item-ctrl danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteRef('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">✕</button>
          </span>
        </div>
        <div class="item-body ${isOpen ? "open" : ""}">
          ${moveHtml}
        </div>
      </div>
    `;
  }

  let fieldsHtml = `
    <div class="field"><label>signal</label>
      <input type="text" value="${obj.signal || ""}"
        onchange="this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'signal',this.value)">
    </div>
    <div class="field"><label>reason</label>
      <input type="text" value="${obj.reason || ""}"
        onchange="this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index},'reason',this.value)">
    </div>
  `;

  return `
    <div class="item">
      <div class="item-head" onclick="this.getRootNode().host.toggleItem('${itemId}')">
        <span class="tri">${isOpen ? "▼" : "▶"}</span>
        <span class="sig">${displayLabel}</span>
        <span class="key">${sig}</span>
        ${tplBadge}
        ${disabledBadge}
        <span class="actions">
          <button class="item-ctrl danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteRef('${devKey}','${containerType}','${versionId || ""}','${sec}',${index})">✕</button>
        </span>
      </div>
      <div class="item-body ${isOpen ? "open" : ""}">
        ${fieldsHtml}
        ${moveHtml}
      </div>
    </div>
  `;
}