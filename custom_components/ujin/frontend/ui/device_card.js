// ui/device_card.js
import { renderBase, renderVersions } from "./containers.js";

export function renderDeviceCard(host, key, dev) {
  const currentName = dev.device_name || "—";
  const manufacturer = dev.manufacturer || "";
  const model = dev.model || "—";
  const collapsed = host.collapsedDevices ? host.collapsedDevices.has(key) : false;

  const isChild = typeof host._isChildDevice === "function" ? host._isChildDevice(key, dev) : false;

  const baseHtml = renderBase(host, key, dev);
  const versionsHtml = renderVersions(host, key, dev);

  return `
    <div class="card">
      <div class="dev-head" data-dev-key="${key}" title="Свернуть/развернуть устройство">
        <span class="tri">${collapsed ? "▶" : "▼"}</span>
        <b>${key}</b>
        <span class="actions">
          <span class="key">model: ${model}</span>
          <button class="small" title="Добавить сущность"
            onclick="event.stopPropagation(); this.getRootNode().host.openAddEntityMenu('${key}')">добавить сущность</button>
          <button class="small" title="Открыть страницу устройства"
            onclick="event.stopPropagation(); this.getRootNode().host.openDevice('${key}')">
            <ha-icon icon="mdi:open-in-new" style="--mdc-icon-size:16px;"></ha-icon>
          </button>
          <span class="sep"></span>
          <button class="small danger" title="Удалить устройство"
            onclick="event.stopPropagation(); this.getRootNode().host.deleteDevice('${key}')">✕</button>
        </span>
      </div>
      ${
        collapsed
          ? ""
          : `<div class="dev-body">
              <div class="meta-block">
                <div class="meta-title">Модель и производитель</div>
                <div class="row"><label>Имя устройства:</label>
                  <input type="text" value="${currentName}" oninput="this.getRootNode().host.updateName('${key}', this.value)">
                </div>
                <div class="row"><label>manufacturer:</label>
                  <input type="text" value="${manufacturer}" onchange="this.getRootNode().host.updateField('${key}', 'manufacturer', this.value)">
                </div>
                <div class="row"><label>model:</label>
                  <input type="text" value="${model}" onchange="this.getRootNode().host.updateField('${key}', 'model', this.value)">
                </div>
                <div class="row"><label>photo:</label>
                  <input type="text" value="${dev.photo || ""}" placeholder="/local/ujin/model.png"
                    onchange="this.getRootNode().host.updateField('${key}', 'photo', this.value.trim())">
                </div>
              </div>

              <div style="margin-top:10px;">
                <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">BASE (общая часть)</h3>
                ${baseHtml}
              </div>

              ${isChild ? `
                <div class="hint" style="margin-top:10px;">
                  Дочерний модуль (bluetooth, ZigBee) — версии не используются, только base.
                </div>
              ` : `
                <div style="margin-top:16px;">
                  <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">VERSIONS (дельты)</h3>
                  ${versionsHtml}
                </div>
              `}
            </div>`
      }
    </div>
  `;
}