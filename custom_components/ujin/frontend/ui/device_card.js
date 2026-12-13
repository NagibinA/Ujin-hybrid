// ui/device_card.js
import { renderBase, renderVersions } from "./containers.js";

export function renderDeviceCard(host, key, dev) {
  const currentName = dev.device_name || "—";
  const model = dev.model || "—";
  
  const baseHtml = renderBase(host, key, dev);
  const versionsHtml = renderVersions(host, key, dev);

  return `
    <div class="card">
      <div class="dev-head">
        <b>${key}</b>
        <span class="key">model: ${model}</span>
      </div>
      <div class="dev-body">
        <div class="row">
          <label>Имя устройства:</label>
          <input type="text" value="${currentName}" oninput="this.getRootNode().host.updateName('${key}', this.value)">
        </div>
        
        <div style="margin-top: 10px;">
          <h3 style="font-size: 14px; margin: 8px 0; color: #1a6fd4;">BASE (общая часть)</h3>
          ${baseHtml}
        </div>

        <div style="margin-top: 16px;">
          <h3 style="font-size: 14px; margin: 8px 0; color: #1a6fd4;">VERSIONS (дельты)</h3>
          ${versionsHtml}
        </div>
      </div>
    </div>
  `;
}