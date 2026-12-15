// ui/climate_fields.js

export function renderClimateFields(host, devKey, containerType, versionId, sec, index, item, refName) {
  const useTpl = !!refName;
  const upd = useTpl
    ? `this.getRootNode().host.updateTemplate('${refName}'`
    : `this.getRootNode().host.updateItem('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;
  const updJson = useTpl
    ? `this.getRootNode().host.updateTemplateJson('${refName}'`
    : `this.getRootNode().host.updateItemJson('${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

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

  const features = item.features || {};
  html += `
    <div class="field" style="flex-direction:column;align-items:flex-start;margin-top:10px;">
      <label>features (JSON)</label>
      <textarea class="json-area" rows="8"
        onchange="${updJson},'features',this.value)">${JSON.stringify(features, null, 2)}</textarea>
    </div>
  `;

  return html;
}