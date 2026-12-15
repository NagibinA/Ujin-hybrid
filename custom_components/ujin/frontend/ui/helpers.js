// ui/helpers.js

export function esc(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

export function renderSelect(list, current, onchangeExpr) {
  const cur = current === undefined || current === null ? "" : String(current);
  const hasCur = list.includes(cur);
  const opts = [];
  if (!hasCur) {
    opts.push(`<option value="${esc(cur)}" selected>${esc(cur || "—")}</option>`);
  }
  for (const v of list) {
    const sel = v === cur ? "selected" : "";
    opts.push(`<option value="${esc(v)}" ${sel}>${esc(v === "" ? "—" : v)}</option>`);
  }
  return `<select onchange="${onchangeExpr}">${opts.join("")}</select>`;
}

export function getTranslation(host, domain, nameKey) {
  if (!nameKey || !host.translations || !host.translations.entity) return "";
  const node = host.translations.entity[domain];
  if (node && node[nameKey] && node[nameKey].name) return node[nameKey].name;
  return "";
}