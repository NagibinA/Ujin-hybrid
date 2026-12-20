// ui/climate_features.js
import { esc } from "./helpers.js";

export function renderClimateFeatures(host, devKey, containerType, versionId, sec, index, refName, features) {
  const useTpl = !!refName;
  const callArgs = useTpl
    ? `'${refName}',null,null,null,null,null`
    : `null,'${devKey}','${containerType}','${versionId || ""}','${sec}',${index}`;

  const isArray = Array.isArray(features);

  if (isArray) {
    const list = features.map((x, i) => `
      <div class="kv-row">
        <input class="kv-val" type="text" value="${esc(x)}"
          onchange="this.getRootNode().host.updateFeatureArrayItem(${callArgs}, ${i}, this.value)">
        <button class="small danger"
          onclick="this.getRootNode().host.deleteFeatureArrayItem(${callArgs}, ${i})">✕</button>
      </div>
    `).join("");

    return `
      <div class="field" style="flex-direction:column;align-items:flex-start;">
        <label>features (список)</label>
        <div style="width:100%;">
          ${list || '<div class="hint">пусто</div>'}
          <button class="small"
            onclick="this.getRootNode().host.addFeatureArrayItem(${callArgs})">+ элемент</button>
        </div>
      </div>
    `;
  }

  const f = (features && typeof features === "object") ? features : {};
  const currentList = Array.isArray(f.current) ? f.current : [];
  const currentNames = Array.isArray(f.current_names) ? f.current_names : [];
  const modeList = Array.isArray(f.mode) ? f.mode : [];
  const presetList = Array.isArray(f.preset) ? f.preset : [];

  let html = `
    <div class="field">
      <label>target</label>
      <input type="text" value="${esc(f.target || "")}"
        onchange="this.getRootNode().host.updateFeatureField(${callArgs}, 'target', this.value)">
    </div>
    <div class="field">
      <label>mode_signal</label>
      <input type="text" value="${esc(f.mode_signal || "")}"
        onchange="this.getRootNode().host.updateFeatureField(${callArgs}, 'mode_signal', this.value)">
    </div>
    <div class="field">
      <label>preset_signal</label>
      <input type="text" value="${esc(f.preset_signal || "")}"
        onchange="this.getRootNode().host.updateFeatureField(${callArgs}, 'preset_signal', this.value)">
    </div>

    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>current</label>
      <div style="width:100%;">
        ${currentList.map((v, i) => `
          <div class="kv-row">
            <input class="kv-val" type="text" value="${esc(v)}"
              onchange="this.getRootNode().host.updateFeatureListItem(${callArgs}, 'current', ${i}, this.value)">
            <button class="small danger"
              onclick="this.getRootNode().host.deleteFeatureListItem(${callArgs}, 'current', ${i})">✕</button>
          </div>
        `).join("") || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addFeatureListItem(${callArgs}, 'current')">+ current</button>
      </div>
    </div>

    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>current_names</label>
      <div style="width:100%;">
        ${currentNames.map((v, i) => `
          <div class="kv-row">
            <input class="kv-val" type="text" value="${esc(v)}"
              onchange="this.getRootNode().host.updateFeatureListItem(${callArgs}, 'current_names', ${i}, this.value)">
            <button class="small danger"
              onclick="this.getRootNode().host.deleteFeatureListItem(${callArgs}, 'current_names', ${i})">✕</button>
          </div>
        `).join("") || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addFeatureListItem(${callArgs}, 'current_names')">+ current_names</button>
      </div>
    </div>

    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>mode</label>
      <div style="width:100%;">
        ${modeList.map((m, i) => `
          <div class="kv-row">
            <input class="kv-key" type="text" value="${esc(Array.isArray(m.value) ? m.value.join(",") : (m.value ?? ""))}" placeholder="value"
              onchange="this.getRootNode().host.updateFeatureModeValue(${callArgs}, ${i}, this.value)">
            <input class="kv-val" type="text" value="${esc(m.hvac || "")}" placeholder="hvac"
              onchange="this.getRootNode().host.updateFeatureModeField(${callArgs}, ${i}, 'hvac', this.value)">
            <input class="kv-val" type="text" value="${esc(m.name || "")}" placeholder="name"
              onchange="this.getRootNode().host.updateFeatureModeField(${callArgs}, ${i}, 'name', this.value)">
            <button class="small danger"
              onclick="this.getRootNode().host.deleteFeatureMode(${callArgs}, ${i})">✕</button>
          </div>
        `).join("") || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addFeatureMode(${callArgs})">+ режим</button>
      </div>
    </div>

    <div class="field" style="flex-direction:column;align-items:flex-start;">
      <label>preset</label>
      <div style="width:100%;">
        ${presetList.map((p, i) => `
          <div class="kv-row">
            <input class="kv-key" type="text" value="${esc(p.value ?? "")}" placeholder="value"
              onchange="this.getRootNode().host.updateFeaturePresetField(${callArgs}, ${i}, 'value', this.value)">
            <input class="kv-val" type="text" value="${esc(p.name || "")}" placeholder="name"
              onchange="this.getRootNode().host.updateFeaturePresetField(${callArgs}, ${i}, 'name', this.value)">
            <button class="small danger"
              onclick="this.getRootNode().host.deleteFeaturePreset(${callArgs}, ${i})">✕</button>
          </div>
        `).join("") || '<div class="hint">пусто</div>'}
        <button class="small"
          onclick="this.getRootNode().host.addFeaturePreset(${callArgs})">+ пресет</button>
      </div>
    </div>
  `;

  return html;
}