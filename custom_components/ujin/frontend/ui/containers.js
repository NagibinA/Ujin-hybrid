// ui/containers.js
import { renderSection } from "./section.js";

export function renderBase(host, devKey, dev) {
  const sections = ["sensors", "switches", "binary_sensors", "numbers", "climate", "selects", "buttons"];
  let html = "";
  for (const sec of sections) {
    const list = dev.base && dev.base[sec] ? dev.base[sec] : [];
    if (list.length === 0) continue;
    html += renderSection(host, devKey, "base", null, sec, list);
  }
  return html || '<div class="hint">Пусто</div>';
}

export function renderVersions(host, devKey, dev) {
  const versions = dev.versions || {};
  const vKeys = Object.keys(versions);
  if (vKeys.length === 0) {
    return '<div class="hint">Версий нет (используется только base)</div>';
  }

  let html = "";
  for (const vid of vKeys) {
    const vDev = versions[vid];
    const isOpen = host.openVersions.has(`${devKey}_${vid}`);
    
    let sectionsHtml = "";
    const sections = ["sensors", "switches", "binary_sensors", "numbers", "climate", "selects", "buttons"];
    for (const sec of sections) {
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
        </div>
        <div class="sec-body ${isOpen ? 'open' : ''}">
          ${sectionsHtml || '<div class="hint">Пустая дельта (наследует base)</div>'}
        </div>
      </div>
    `;
  }
  return html;
}