// ui/views_backup.js
import { esc } from "./helpers.js";

// Имя базы устройств в рабочей директории интеграции
const MANIFEST_FILENAME = "ujin_device_manifest.json";

const BACKUP_PREFIX = "ujin_device_manifest_backup_";

// Дата и время из имени копии: ujin_device_manifest_backup_2026-12-22_19-05-00.json
function backupStamp(name) {
  const m = name.match(/_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.json$/);
  if (!m) return null;
  return `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}:${m[6]}`;
}

export const backupViews = {
  openBackups() {
    this.currentTab = "backups";
    this.currentView = "backups";
    this.currentDevice = null;
    this._backupList = [];
    this.renderContent();
  },

  async _loadBackupList() {
    try {
      const res = await this._hass.callApi("GET", "ujin/manifest_backups");
      this._backupList = (res && res.files) || [];
    } catch (e) {
      console.warn("Не удалось получить список копий:", e);
      this._backupList = [];
    }
  },

  async _bindBackupsPage() {
    await this._loadBackupList();
    const listEl = this.shadowRoot.getElementById("backups-list");
    if (listEl) listEl.innerHTML = this._renderBackupRows();
  },

  // Сводка по текущей базе устройств
  _backupStats() {
    return this._statsOf(this.manifest);
  },

  // Универсальная сводка по произвольной базе (текущей, файлу, копии)
  _statsOf(data) {
    const m = (data && typeof data === "object") ? data : {};
    let devices = 0, signals = 0;
    for (const [k, v] of Object.entries(m)) {
      if (k.startsWith("_")) continue;
      if (v && typeof v === "object") devices++;
      const containers = [v && v.base, ...(v && v.versions ? Object.values(v.versions) : [])];
      for (const c of containers) {
        if (!c || typeof c !== "object") continue;
        for (const list of Object.values(c)) {
          if (Array.isArray(list)) signals += list.length;
        }
      }
    }
    const templates = Object.keys(m._templates || {}).length;
    const modules = Object.keys(m._modules || {}).length;
    return { devices, templates, modules, signals };
  },

  _renderBackupRows() {
    const files = this._backupList || [];
    if (files.length === 0) {
      return `<div class="hint" style="padding:8px;">Копий пока нет. Они создаются автоматически при загрузке базы устройств.</div>`;
    }
    return files.map(f => {
      const stamp = backupStamp(f.name) || "—";
      return `
        <div class="pick-row" data-backup-name="${esc(f.name)}">
          <span class="name">${esc(stamp)}</span>
          <span class="sig">${f.size} B</span>
          <span class="type">
            <button class="small primary" onclick="this.getRootNode().host._backupRestore('${esc(f.name)}')">Просмотр</button>
            <button class="small danger" onclick="this.getRootNode().host._backupDelete('${esc(f.name)}')">✕</button>
          </span>
        </div>
      `;
    }).join("");
  },

  renderBackupsPage() {
    const st = this._backupStats();
    return `
      <div class="device-page">
        <div class="page-actions">
          <span class="page-title">Резервные копии</span>
          <button class="small primary" onclick="this.getRootNode().host._manifestExport()">Сохранить базу на диск</button>
          <button class="small" onclick="this.getRootNode().host._manifestImport()">Загрузить базу из файла</button>
          <button class="small" onclick="this.getRootNode().host._bindBackupsPage()">Обновить</button>
        </div>

        <div class="meta-block">
          <div class="meta-title">Текущая база устройств</div>
          <div class="row"><label>файл</label><span><code>${esc(MANIFEST_FILENAME)}</code></span></div>
          <div class="row"><label>устройств</label><span>${st.devices}</span></div>
          <div class="row"><label>шаблонов</label><span>${st.templates}</span></div>
          <div class="row"><label>модулей (m)</label><span>${st.modules}</span></div>
          <div class="row"><label>ссылок на сигналы</label><span>${st.signals}</span></div>
          <div class="hint" style="margin-top:6px;">
            «Сохранить базу на диск» — скачать текущую базу под исходным именем.
            «Загрузить базу из файла» — сначала открывается просмотр выбранного файла,
            загрузка подтверждается в окне просмотра. Перед заменой автоматически
            создаётся копия в списке ниже. Если копию создать не удалось, загрузка отменяется.
          </div>
        </div>

        <div class="meta-block">
          <div class="meta-title">Копии в <code>backups/</code> (хранятся последние 20)</div>
          <div id="backups-list" class="list-scroll">
            <div class="hint">Загрузка списка...</div>
          </div>
        </div>
      </div>
    `;
  },

  // ---------- Резервное копирование базы устройств ----------

  _manifestExport() {
    if (!this.manifest || typeof this.manifest !== "object") {
      alert("База устройств не загружена — сохранять нечего.");
      return;
    }
    const name = MANIFEST_FILENAME;
    try {
      const blob = new Blob([JSON.stringify(this.manifest, null, 2)],
        { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this._setStatus("✓", "ok");
    } catch (e) {
      alert("Не удалось сохранить базу устройств: " + (e.message || e));
    }
  },

  // Резервная копия базы перед перезаписью: имя с датой и временем
  async _manifestBackup() {
    if (!this.manifest || typeof this.manifest !== "object") return false;
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
      `_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    const backupName = MANIFEST_FILENAME.replace(/\.json$/i, "") +
      `_backup_${stamp}.json`;
    try {
      await this._hass.callApi("POST", "ujin/manifest_backup", {
        name: backupName,
        content: this.manifest,
      });
      return true;
    } catch (e) {
      console.warn("Не удалось создать резервную копию базы устройств:", e);
      alert("Резервную копию создать не удалось: " + (e.message || e) +
        "\nЗагрузка отменена — иначе прежняя база была бы потеряна.");
      return false;
    }
  },

  // ---------- Просмотр загружаемой базы ----------

  _closeImportModal() {
    const ov = this.shadowRoot.getElementById("backup-preview-overlay");
    if (ov) ov.remove();
  },

  // Модальный просмотр базы перед загрузкой/восстановлением.
  // onConfirm вызывается только после нажатия «Загрузить» в окне.
  _showImportModal({ title, fileName, data, onConfirm }) {
    const root = this.shadowRoot;
    this._closeImportModal();

    const st = this._statsOf(data);
    const warnings = [];
    if (!data._meta || !data._integration) {
      warnings.push("нет секций _meta/_integration — сервер отклонит этот файл, текущая база не изменится");
    }
    if (!data._templates) {
      warnings.push("нет секции _templates — будет создана пустой, текущие шаблоны пропадут из базы");
    }
    if (!data._modules) {
      warnings.push("нет секции _modules — будет создана пустой, привязки кодов модулей пропадут");
    }

    const devKeys = Object.keys(data).filter(k => !k.startsWith("_"));
    const devRows = devKeys.map(k => {
      const d = (data[k] && typeof data[k] === "object") ? data[k] : {};
      let sigs = 0;
      const containers = [d.base, ...Object.values(d.versions || {})];
      for (const c of containers) {
        if (!c || typeof c !== "object") continue;
        for (const list of Object.values(c)) {
          if (Array.isArray(list)) sigs += list.length;
        }
      }
      return `
        <div class="pick-row">
          <span class="name">${esc(d.device_name || k)}</span>
          <span class="sig">${esc(d.model || k)}</span>
          <span class="type badge">сигналов: ${sigs}</span>
        </div>
      `;
    }).join("") || `<div class="hint" style="padding:6px;">устройств в файле нет</div>`;

    const raw = JSON.stringify(data, null, 2);

    const warnHtml = warnings.length
      ? `<div style="background:#fde68a; color:#92400e; border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:13px;">
          <b>Предупреждения:</b>
          <ul style="margin:4px 0 0 18px;">${warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul>
        </div>`
      : "";

    const overlay = document.createElement("div");
    overlay.id = "backup-preview-overlay";
    overlay.style.cssText = "position:fixed; inset:0; background:rgba(16,35,60,.45); z-index:999; display:flex; align-items:center; justify-content:center;";
    overlay.innerHTML = `
      <div style="background:#fff; border-radius:12px; max-width:680px; width:92%; max-height:85vh; display:flex; flex-direction:column; box-shadow:0 10px 40px rgba(0,0,0,.3);">
        <div style="padding:12px 16px; border-bottom:1px solid #d7dde3; font-weight:bold; font-size:15px;">
          ${esc(title)}: <span style="color:#5c6b7a; font-weight:normal;">${esc(fileName)}</span>
        </div>
        <div style="padding:12px 16px; overflow-y:auto;">
          ${warnHtml}
          <div style="display:flex; gap:16px; flex-wrap:wrap; margin-bottom:10px; font-size:13px;">
            <span>устройств: <b>${st.devices}</b></span>
            <span>шаблонов: <b>${st.templates}</b></span>
            <span>модулей (m): <b>${st.modules}</b></span>
            <span>ссылок на сигналы: <b>${st.signals}</b></span>
          </div>
          <div class="hint" style="margin-bottom:4px;">Устройства в файле (${devKeys.length}):</div>
          <div style="border:1px solid #d7dde3; border-radius:8px; max-height:220px; overflow-y:auto; margin-bottom:10px; background:#fbfcfe;">
            ${devRows}
          </div>
          <div class="hint" style="margin-bottom:4px;">Файл (JSON, целиком — ${raw.length} символов):</div>
          <pre style="background:#f4f6f8; border:1px solid #e8edf2; border-radius:6px; padding:8px 10px; font-size:11px; line-height:1.4; max-height:260px; overflow:auto; margin:0; white-space:pre;">${esc(raw)}</pre>
        </div>
        <div style="padding:10px 16px; border-top:1px solid #d7dde3; display:flex; gap:8px; justify-content:flex-end;">
          <button id="bp-cancel">Отмена</button>
          <button id="bp-confirm" class="primary">Загрузить</button>
        </div>
      </div>
    `;
    root.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) this._closeImportModal();
    });
    overlay.querySelector("#bp-cancel").addEventListener("click", () => this._closeImportModal());
    overlay.querySelector("#bp-confirm").addEventListener("click", () => {
      this._closeImportModal();
      onConfirm();
    });
  },

  _manifestImport() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || ""));
          if (!data || typeof data !== "object" || Array.isArray(data)) {
            alert("Файл не похож на базу устройств: ожидается JSON-объект.");
            return;
          }
          // Сначала просмотр файла, подтверждение — в окне просмотра
          this._showImportModal({
            title: "Загрузка базы устройств",
            fileName: file.name,
            data,
            onConfirm: async () => {
              const backedUp = await this._manifestBackup();
              if (!backedUp) return;

              if (!data._templates) data._templates = {};
              if (!data._modules) data._modules = {};

              // POST первым: если сервер отклонил файл — база в редакторе не меняется
              try {
                await this._hass.callApi("POST", "ujin/manifest", data);
              } catch (e) {
                alert("Сервер отклонил базу устройств: " + (e.message || e) +
                  "\nТекущая база не изменена.");
                return;
              }

              // POST прошёл — только теперь заменяем базу в редакторе
              this.manifest = data;
              this.markDirty();
              this._setStatus("✓", "ok");
              alert("База устройств загружена. Интеграция пересоберёт сущности по новой базе.");
              await this._bindBackupsPage();
              this.renderContent();
            },
          });
        } catch (e) {
          alert("Ошибка загрузки базы устройств: " + (e.message || e));
        }
      };
      reader.readAsText(file);
    };
    input.click();
  },

  // ---------- Восстановление и удаление копий ----------

  async _backupRestore(name) {
    let res;
    try {
      res = await this._hass.callApi(
        "GET", `ujin/manifest_backups?name=${encodeURIComponent(name)}`
      );
    } catch (e) {
      alert("Не удалось прочитать копию: " + (e.message || e));
      return;
    }
    const data = res && res.content;
    if (!data || typeof data !== "object") {
      alert("Копия повреждена: содержимое не читается.");
      return;
    }
    const stamp = backupStamp(name) || name;

    // Сначала просмотр копии, подтверждение — в окне просмотра
    this._showImportModal({
      title: "Восстановление из копии",
      fileName: stamp,
      data,
      onConfirm: async () => {
        const backedUp = await this._manifestBackup();
        if (!backedUp) return;

        if (!data._templates) data._templates = {};
        if (!data._modules) data._modules = {};

        // POST первым: при отказе сервера текущая база не трогается
        try {
          await this._hass.callApi("POST", "ujin/manifest", data);
        } catch (e) {
          alert("Сервер отклонил копию: " + (e.message || e) +
            "\nТекущая база не изменена.");
          return;
        }

        // POST прошёл — только теперь заменяем базу в редакторе
        this.manifest = data;
        this.markDirty();
        this._setStatus("✓", "ok");
        alert("База восстановлена из копии. Интеграция пересоберёт сущности.");
        await this._bindBackupsPage();
        this.renderContent();
      },
    });
  },

  _backupDelete(name) {
    const stamp = backupStamp(name) || name;
    if (!confirm(`Удалить копию от ${stamp}?\nВосстановить её после удаления будет нельзя.`)) return;
    this._hass.callApi("DELETE", `ujin/manifest_backups?name=${encodeURIComponent(name)}`)
      .then(() => this._bindBackupsPage())
      .catch(e => alert("Ошибка удаления: " + (e.message || e)));
  },
};
