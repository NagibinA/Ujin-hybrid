// ui/containers.js
import { renderSection } from "./section.js";
import { esc } from "./helpers.js";

const ALL_SECTIONS = [
  "sensors", "switches", "binary_sensors", "numbers", "climate",
  "selects", "buttons", "lights", "valves", "texts", "covers", "meters"
];

export function renderBase(host, devKey, dev) {
  let html = "";
  for (const sec of ALL_SECTIONS) {
    const list = dev.base && dev.base[sec] ? dev.base[sec] : [];
    if (list.length === 0) continue;
    html += renderSection(host, devKey, "base", null, sec, list);
  }
  return html || '<div class="hint">Пусто</div>';
}

export function renderVersions(host, devKey, dev) {
  const versions = dev.versions || {};
  const vKeys = Object.keys(versions);

  const addVersionBtn = `
    <div style="margin:6px 0;">
      <button class="small" onclick="this.getRootNode().host.addVersion('${devKey}')">+ версия</button>
    </div>
  `;

  if (vKeys.length === 0) {
    return `${addVersionBtn}<div class="hint">Версий нет (используется только base)</div>`;
  }

  let html = addVersionBtn;
  for (const vid of vKeys) {
    const vDev = versions[vid];
    const isOpen = host.openVersions.has(`${devKey}_${vid}`);

    let sectionsHtml = "";
    for (const sec of ALL_SECTIONS) {
      const list = vDev && vDev[sec] ? vDev[sec] : [];
      if (list.length === 0) continue;
      sectionsHtml += renderSection(host, devKey, "ver", vid, sec, list);
    }

    html += `
      <div class="sec">
        <div class="sec-head" onclick="this.getRootNode().host.toggleVersion('${devKey}', '${vid}')">
          <span class="tri">${isOpen ? "▼" : "▶"}</span>
          <b>Версия ${vid}</b>
          <span class="cnt">дельта</span>
          <span class="actions">
            <button class="small danger" onclick="event.stopPropagation(); this.getRootNode().host.deleteVersion('${devKey}','${vid}')">✕</button>
          </span>
        </div>
        <div class="sec-body ${isOpen ? "open" : ""}">
          ${sectionsHtml || `
            <div class="hint" style="margin:6px 0;">
              Пустая дельта (наследует base)
              <button class="small primary" style="margin-left:6px;"
                onclick="this.getRootNode().host.openNewTemplateForDevice('${esc(devKey)}','${esc(vid)}')">+ сущность в версию</button>
            </div>`}
        </div>
      </div>
    `;
  }
  return html;
}