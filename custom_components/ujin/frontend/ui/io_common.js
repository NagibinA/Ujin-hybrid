// ui/io_common.js
//
// Общие хелперы для экспорта/импорта (шаблоны, устройства).
// Не привязаны к конкретной сущности — работают с произвольными записями.

export const IO_FORMAT_VERSION = 1;
export const IO_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IO_KEY_RE = /^[^\s.][^\s]*$/;

export function ioDateStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function ioShortValue(v) {
  if (v === undefined) return "—";
  let s;
  try {
    s = typeof v === "string" ? v : JSON.stringify(v);
  } catch {
    s = String(v);
  }
  if (s === undefined) s = "—";
  return s.length > 80 ? s.slice(0, 77) + "…" : s;
}

// Таблица отличий между двумя записями (объектами).
// Возвращает массив { field, existing, incoming }.
export function ioDiffRecords(existing, incoming) {
  const ex = existing && typeof existing === "object" ? existing : {};
  const inc = incoming && typeof incoming === "object" ? incoming : {};
  const fields = Array.from(new Set([...Object.keys(ex), ...Object.keys(inc)])).sort();
  const diffs = [];
  for (const f of fields) {
    const hasEx = Object.prototype.hasOwnProperty.call(ex, f);
    const hasInc = Object.prototype.hasOwnProperty.call(inc, f);
    const a = hasEx ? ex[f] : undefined;
    const b = hasInc ? inc[f] : undefined;
    let same = false;
    if (hasEx && hasInc) {
      try {
        same = JSON.stringify(a) === JSON.stringify(b);
      } catch {
        same = String(a) === String(b);
      }
    }
    if (same) continue;
    diffs.push({
      field: f,
      existing: hasEx ? ioShortValue(a) : "— (нет)",
      incoming: hasInc ? ioShortValue(b) : "— (нет)",
    });
  }
  return diffs;
}

// Блок сравнения «Существующий / Загружаемый» + таблица отличий.
// r: { existing, record }
export function ioRenderConflictBlock(r) {
  const diffs = ioDiffRecords(r.existing, r.record);
  const exJson = JSON.stringify(r.existing || {}, null, 2);
  const incJson = JSON.stringify(r.record || {}, null, 2);

  const diffRows = diffs
    .map(
      (d) => `
      <tr>
        <td style="padding:2px 6px; font-family:monospace; font-size:11px;">${escapeHtml(d.field)}</td>
        <td style="padding:2px 6px; background:#fef2f2; color:#991b1b; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.existing)}</td>
        <td style="padding:2px 6px; background:#ecfdf5; color:#065f46; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.incoming)}</td>
      </tr>
    `
    )
    .join("");

  return `
    <details style="margin:4px 0 8px 0;" open>
      <summary style="cursor:pointer; font-size:12px; color:#92400e;">
        Конфликт: существующий и загружаемый отличаются (${diffs.length} полей) — показать
      </summary>
      <div style="display:flex; gap:12px; flex-wrap:wrap; margin-top:6px;">
        <div style="flex:1; min-width:240px;">
          <div class="hint" style="margin-bottom:2px; color:#991b1b;"><b>Существующий</b></div>
          <pre style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:220px; overflow:auto; margin:0; white-space:pre;">${escapeHtml(exJson)}</pre>
        </div>
        <div style="flex:1; min-width:240px;">
          <div class="hint" style="margin-bottom:2px; color:#065f46;"><b>Загружаемый</b></div>
          <pre style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4; max-height:220px; overflow:auto; margin:0; white-space:pre;">${escapeHtml(incJson)}</pre>
        </div>
      </div>
      ${
        diffs.length
          ? `
        <div style="margin-top:6px; overflow-x:auto;">
          <table style="border-collapse:collapse; width:100%; font-size:11px;">
            <thead>
              <tr style="background:#eef2f6;">
                <th style="text-align:left; padding:2px 6px;">поле</th>
                <th style="text-align:left; padding:2px 6px;">существующий</th>
                <th style="text-align:left; padding:2px 6px;">загружаемый</th>
              </tr>
            </thead>
            <tbody>${diffRows}</tbody>
          </table>
        </div>
      `
          : `<div class="hint" style="margin-top:6px;">Записи идентичны по содержимому.</div>`
      }
    </details>
  `;
}

// Резервирование имени: baseKey, baseKey-import, baseKey-import-2, …
// existing — объект-хранилище (например, _templates или manifest),
// reserved — Set имён, которые нельзя занимать.
// addToReserved — добавлять ли выбранное имя в reserved (по умолчанию true).
export function ioResolveName(baseKey, existing, reserved, addToReserved = true) {
  const ex = existing || {};
  const res = reserved || new Set();
  const isFree = (k) =>
    !Object.prototype.hasOwnProperty.call(ex, k) && !res.has(k);

  if (isFree(baseKey)) {
    if (addToReserved) res.add(baseKey);
    return baseKey;
  }

  const first = `${baseKey}-import`;
  if (isFree(first)) {
    if (addToReserved) res.add(first);
    return first;
  }

  let n = 2;
  while (!isFree(`${baseKey}-import-${n}`)) n += 1;
  const finalKey = `${baseKey}-import-${n}`;
  if (addToReserved) res.add(finalKey);
  return finalKey;
}

function escapeHtml(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}