// ui/climate_fields.js
import { renderClimateFeatures } from "./climate_features.js";

export function renderClimateFields(host, devKey, containerType, versionId, sec, index, item, refName) {
  const useTpl = !!refName;
  const upd = useTpl
    ? `this.getRootNode().host.updateTemplate('${refName}'`
    : `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

  const note = useTpl
    ? `<div class="hint" style="margin-bottom:6px;color:#b7791f;">Редактируется шаблон <b>${refName}</b></div>`
    : "";

  let html = note + `
    <div class="field"><label>signal</label>
      <input type="text" value="${item.signal || ""}" onchange="${upd},'signal',this.value)">
    </div>
    <div class="field"><label>name</label>
      <input type="text" value="${item.name || ""}" onchange="${upd},'name',this.value)">
    </div>
  `;

  html += renderClimateFeatures(host, devKey, containerType, versionId, sec, index, refName, item.features || {});
  return html;
}