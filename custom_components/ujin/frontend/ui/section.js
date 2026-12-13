// ui/section.js
import { renderItem } from "./item.js";

export function renderSection(host, devKey, containerType, versionId, sec, list) {
  const secId = `${devKey}_${containerType}_${versionId || ""}_${sec}`;
  const isOpen = host.openSections.has(secId);
  
  let itemsHtml = "";
  for (let i = 0; i < list.length; i++) {
    // Передаем containerType и versionId в renderItem
    itemsHtml += renderItem(host, devKey, containerType, versionId, sec, i, list[i]);
  }

  return `
    <div class="sec">
      <div class="sec-head" onclick="this.getRootNode().host.toggleSection('${secId}')">
        <span class="tri">${isOpen ? "▼" : "▶"}</span>
        <b>${sec}</b>
        <span class="cnt">${list.length}</span>
      </div>
      <div class="sec-body ${isOpen ? 'open' : ''}" id="${secId}">
        ${itemsHtml}
      </div>
    </div>
  `;
}