// ui/modules.js

export function renderModules(host) {
  const modules = (host.manifest && host.manifest._modules) || {};
  const ids = Object.keys(modules);
  const collapsed = host.modulesCollapsed;

  const head = `
    <div class="dev-head" style="cursor:pointer; user-select:none;" onclick="this.getRootNode().host.toggleModulesCollapsed()">
      <span class="tri">${collapsed ? "▶" : "▼"}</span>
      <b>Модули</b>
      <span class="key">${ids.length}</span>
      <button class="ui-filter-btn primary" onclick="event.stopPropagation(); this.getRootNode().host.addModule()">создать модуль</button>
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
    const model = modules[id] || "";
    rowsHtml += `
      <div class="mod-row">
        <span class="mod-id">${id}</span>
        <input type="text" value="${model}"
          placeholder="модель (например, zgb_gs361a_h04)"
          onchange="this.getRootNode().host.updateModule('${id}', this.value.trim())">
        <button class="small danger" onclick="this.getRootNode().host.deleteModule('${id}')">✕</button>
      </div>
    `;
  }

  return `
    <div class="card">
      ${head}
      <div class="dev-body scroll-block">${rowsHtml}</div>
    </div>
  `;
}