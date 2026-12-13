// climate_fields.js

export function renderClimateFields(host, devKey, sec, index, item) {
  // Стандартные поля тоже нужны
  let html = `
    <div class="field">
      <label>signal</label>
      <input type="text" value="${item.signal || ""}" onchange="this.getRootNode().host.updateItem('${devKey}','${sec}',${index},'signal',this.value)">
    </div>
    <div class="field">
      <label>name</label>
      <input type="text" value="${item.name || ""}" onchange="this.getRootNode().host.updateItem('${devKey}','${sec}',${index},'name',this.value)">
    </div>
  `;

  // Редактор features
  const features = item.features || {};
  const featuresText = JSON.stringify(features, null, 2);
  
  html += `
    <div class="field" style="flex-direction: column; align-items: flex-start; margin-top: 10px;">
      <label>features (JSON)</label>
      <textarea style="width: 100%; height: 150px; font-family: monospace; font-size: 12px;" 
        onchange="this.getRootNode().host.updateItemJson('${devKey}','${sec}',${index},'features',this.value)">${featuresText}</textarea>
      <div class="hint" style="font-size: 11px; margin-top: 4px;">
        Пример: {"target": "treg", "current": ["term"], "mode_signal": "treg-type", ...}
      </div>
    </div>
  `;

  return html;
}