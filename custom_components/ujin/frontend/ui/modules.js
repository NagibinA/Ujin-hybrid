// ui/modules.js

export function renderModules(host) {
  const modules = (host.manifest && host.manifest._modules) || {};
  const ids = Object.keys(modules);
  const collapsed = host.modulesCollapsed;

  const devKeys = host.manifest
    ? Object.keys(host.manifest).filter(k => !k.startsWith("_"))
    : [];

  const head = `
    <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleModulesCollapsed()">
      <span class="tri">${collapsed ? "▶" : "▼"}</span>
      <b>Модули</b>
      <span class="key">${ids.length}</span>
      <button class="small" onclick="event.stopPropagation(); this.getRootNode().host.addModule()">+ модуль</button>
    </div>
  `;

  if (collapsed) return `<div class="card">${head}</div>`;

  if (ids.length === 0) {
    return `
      <div class="card">
        ${head}
        <div class="dev-body"><div class="hint">Модулей нет.</div></div>
      </div>
    `;
  }

  let rowsHtml = "";
  for (const id of ids) {
    const devKey = modules[id] || "";
    const exists = devKeys.includes(devKey);
    rowsHtml += `
      <div class="mod-row">
        <span class="mod-id">${id}</span>
        <input type="text" value="${devKey}"
          placeholder="ключ устройства"
          onchange="this.getRootNode().host.updateModule('${id}', this.value.trim())">
        ${exists ? "" : `<span class="badge err">нет устройства</span>`}
        <button class="small danger" onclick="this.getRootNode().host.deleteModule('${id}')">✕</button>
      </div>
    `;
  }

  return `
    <div class="card">
      ${head}
      <div class="dev-body">${rowsHtml}</div>
    </div>
  `;
}