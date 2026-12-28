// ui/views_device.js
import { renderBase, renderVersions, renderDeviceSectionFilter } from "./containers.js";
import { esc } from "./helpers.js";

export const deviceViews = {
  _deviceSectionFilterInput(value) {
    this.deviceSectionFilter = value || "";
    if (this.currentDevice) this.renderContent();
  },

  renderDevicePage(devKey) {
    const dev = this.manifest[devKey];
    const name = dev.device_name || devKey;

    const modules = Object.keys(this.manifest._modules || {})
      .filter(id => this.manifest._modules[id] === devKey);

    const modulesChips = modules.length
      ? modules.map(id => `<span class="chip">ID ${id}</span>`).join("")
      : `<span class="hint">нет привязанных модулей</span>`;

    const baseHtml = renderBase(this, devKey, dev);
    const versionsHtml = renderVersions(this, devKey, dev);
    const sectionFilterHtml = renderDeviceSectionFilter(this, devKey);

    return `
      <div class="device-page">
        <div class="page-actions">
          <button class="small" onclick="this.getRootNode().host.closeDevice()">← Назад</button>
          <span class="page-title">${esc(name)}</span>
          <button class="small primary" onclick="this.getRootNode().host.openAddEntityMenu('${esc(devKey)}')">добавить сущность</button>
          <button class="small" onclick="this.getRootNode().host.exportCurrentDevice('${esc(devKey)}')">выгрузить это устройство</button>
          <button class="small" onclick="this.getRootNode().host.openDeviceImport()">загрузить из файла</button>
          <button class="small danger" onclick="this.getRootNode().host.deleteDevice('${esc(devKey)}')">✕ Удалить</button>
        </div>

        <div class="device-page-top">
          <div style="display:flex; flex-direction:column; gap:8px; width:280px;">
            <div class="device-photo" id="dev-photo">
              <ha-icon class="ph-icon" icon="mdi:devices"></ha-icon>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="small" onclick="this.getRootNode().host.openChoosePhoto('${esc(devKey)}')">📷 Выбрать фото</button>
              ${dev.photo ? `<button class="small danger" onclick="this.getRootNode().host.clearDevicePhoto('${esc(devKey)}')">✕ Убрать</button>` : ""}
            </div>
            <div class="field" style="margin:0;">
              <label style="width:auto; margin-right:4px;">photo:</label>
              <input type="text" value="${esc(dev.photo || "")}" placeholder="/local/ujin/model.png"
                onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'photo', this.value.trim())"
                style="flex:1; min-width:0;">
            </div>
          </div>

          <div class="device-info">
            <div class="meta-block">
              <div class="meta-title">Модель и производитель</div>
              <div class="row"><label>Имя устройства:</label>
                <input type="text" value="${esc(dev.device_name || "")}" oninput="this.getRootNode().host.updateName('${esc(devKey)}', this.value)">
              </div>
              <div class="row"><label>manufacturer:</label>
                <input type="text" value="${esc(dev.manufacturer || "")}" onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'manufacturer', this.value)">
              </div>
              <div class="row"><label>model:</label>
                <input type="text" value="${esc(dev.model || "")}" onchange="this.getRootNode().host.updateField('${esc(devKey)}', 'model', this.value)">
              </div>
              <div class="row"><label>Модули:</label>
                <div class="modules-chips">${modulesChips}</div>
              </div>
            </div>
          </div>
        </div>

        ${sectionFilterHtml}

        <div style="margin-top:10px;">
          <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">BASE (общая часть)</h3>
          ${baseHtml}
        </div>

        <div style="margin-top:16px;">
          <h3 style="font-size:14px;margin:8px 0;color:#1a6fd4;">VERSIONS (дельты)</h3>
          ${versionsHtml}
        </div>
      </div>
    `;
  },

  _bindDevicePage(devKey) {
    const dev = this.manifest[devKey];
    if (!dev) return;
    const photoEl = this.shadowRoot.getElementById("dev-photo");
    if (!photoEl) return;

    if (dev.photo) {
      const img = new Image();
      img.onload = () => { photoEl.innerHTML = ""; photoEl.appendChild(img); };
      img.onerror = () => this._autoPhoto(devKey);
      img.src = dev.photo;
      return;
    }
    this._autoPhoto(devKey);
  },

  _autoPhoto(devKey) {
    const dev = this.manifest[devKey];
    const photoEl = this.shadowRoot.getElementById("dev-photo");
    if (!dev || !photoEl) return;

    const candidates = this._photoCandidates(devKey);
    let idx = 0;
    const tryLoad = () => {
      if (idx >= candidates.length) return;
      const url = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        photoEl.innerHTML = "";
        photoEl.appendChild(img);
        if (!dev.photo) dev.photo = url;
      };
      img.onerror = tryLoad;
      img.src = url;
    };
    tryLoad();
  },
};