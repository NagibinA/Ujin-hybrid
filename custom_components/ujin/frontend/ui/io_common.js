// ui/io_common.js
//
// Общие хелперы для экспорта/импорта (шаблоны, устройства, база ключей).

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
      try { same = JSON.stringify(a) === JSON.stringify(b); }
      catch { same = String(a) === String(b); }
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

export function ioRenderConflictBlock(r) {
  const diffs = ioDiffRecords(r.existing, r.record);
  const exJson = JSON.stringify(r.existing || {}, null, 2);
  const incJson = JSON.stringify(r.record || {}, null, 2);

  const diffRows = diffs.map(d => `
    <tr>
      <td style="padding:2px 6px; font-family:monospace; font-size:11px;">${escapeHtml(d.field)}</td>
      <td style="padding:2px 6px; background:#fef2f2; color:#991b1b; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.existing)}</td>
      <td style="padding:2px 6px; background:#ecfdf5; color:#065f46; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.incoming)}</td>
    </tr>
  `).join("");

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
      ${diffs.length ? `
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
      ` : `<div class="hint" style="margin-top:6px;">Записи идентичны по содержимому.</div>`}
    </details>
  `;
}

export function ioResolveName(baseKey, existing, reserved, addToReserved = true) {
  const ex = existing || {};
  const res = reserved || new Set();
  const isFree = (k) => !Object.prototype.hasOwnProperty.call(ex, k) && !res.has(k);
  if (isFree(baseKey)) { if (addToReserved) res.add(baseKey); return baseKey; }
  const first = `${baseKey}-import`;
  if (isFree(first)) { if (addToReserved) res.add(first); return first; }
  let n = 2;
  while (!isFree(`${baseKey}-import-${n}`)) n += 1;
  const finalKey = `${baseKey}-import-${n}`;
  if (addToReserved) res.add(finalKey);
  return finalKey;
}

export function ioActionSelectHtml(record, opts = {}) {
  const action = record.action || "skip";
  return `
    <select class="ui-filter-select" style="height:26px; padding:0 4px; font-size:12px;"
      onchange="this.getRootNode().host.${opts.onChange || "_ioSetAction"}(${opts.idx}, this.value)">
      <option value="skip" ${action === "skip" ? "selected" : ""}>пропустить</option>
      <option value="replace" ${action === "replace" ? "selected" : ""}>заменить</option>
      <option value="rename" ${action === "rename" ? "selected" : ""}>переименовать</option>
    </select>
  `;
}

function escapeHtml(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

// =========================================================================
// Diff устройств (поля + секции/версии по signal)
// =========================================================================

function _devSignalMap(dev, templates) {
  const map = new Map();
  if (!dev || typeof dev !== "object") return map;
  const containers = [
    ["base", dev.base],
    ...Object.entries(dev.versions || {}).map(([ver, body]) => [`ver:${ver}`, body]),
  ];
  for (const [label, body] of containers) {
    if (!body || typeof body !== "object") continue;
    for (const [sec, list] of Object.entries(body)) {
      if (!Array.isArray(list)) continue;
      for (const ref of list) {
        let signal = null;
        let keyRef = null;
        if (typeof ref === "string") {
          keyRef = ref;
          const tpl = templates && templates[ref];
          if (tpl && tpl.signal) signal = tpl.signal;
        } else if (ref && typeof ref === "object" && ref.signal) {
          signal = ref.signal;
        }
        if (!signal && !keyRef) continue;
        const id = signal || keyRef;
        map.set(`${label}|${sec}|${id}`, {
          label, sec, id, signal, keyRef,
          value: typeof ref === "string" ? { __ref: ref } : ref,
        });
      }
    }
  }
  return map;
}

export function ioDiffDevices(existing, incoming, templates) {
  const ex = existing && typeof existing === "object" ? existing : {};
  const inc = incoming && typeof incoming === "object" ? incoming : {};

  // верхнеуровневые поля (кроме base/versions)
  const skip = new Set(["base", "versions"]);
  const fieldKeys = Array.from(new Set([...Object.keys(ex), ...Object.keys(inc)]))
    .filter(k => !skip.has(k))
    .sort();
  const fields = [];
  for (const f of fieldKeys) {
    const hasEx = Object.prototype.hasOwnProperty.call(ex, f);
    const hasInc = Object.prototype.hasOwnProperty.call(inc, f);
    const a = hasEx ? ex[f] : undefined;
    const b = hasInc ? inc[f] : undefined;
    let same = false;
    if (hasEx && hasInc) {
      try { same = JSON.stringify(a) === JSON.stringify(b); }
      catch { same = String(a) === String(b); }
    }
    if (same) continue;
    fields.push({
      field: f,
      existing: hasEx ? ioShortValue(a) : "— (нет)",
      incoming: hasInc ? ioShortValue(b) : "— (нет)",
    });
  }

  // секции/версии
  const exMap = _devSignalMap(ex, templates);
  const incMap = _devSignalMap(inc, templates);

  const added = [];
  const removed = [];
  const changed = [];

  for (const [k, v] of incMap.entries()) {
    if (!exMap.has(k)) {
      added.push(v);
    } else {
      const old = exMap.get(k);
      const oldRef = old.keyRef || null;
      const newRef = v.keyRef || null;
      let same = true;
      if (oldRef && newRef) same = oldRef === newRef;
      else if (oldRef || newRef) same = false;
      else {
        try { same = JSON.stringify(old.value) === JSON.stringify(v.value); }
        catch { same = String(old.value) === String(v.value); }
      }
      if (!same) changed.push({ ...v, existingValue: old.value });
    }
  }
  for (const [k, v] of exMap.entries()) {
    if (!incMap.has(k)) removed.push(v);
  }

  return { fields, added, removed, changed };
}

function _diffItemHtml(item, kind) {
  const ref = item.keyRef ? ` <span class="badge">${escapeHtml(item.keyRef)}</span>` : "";
  const sig = item.signal ? ` <span class="key">${escapeHtml(item.signal)}</span>` : "";
  const label = `${item.label} / ${item.sec}`;
  return `<li>${escapeHtml(label)}: <b>${escapeHtml(item.id)}</b>${sig}${ref}</li>`;
}

export function ioRenderDeviceDiff(r, templates) {
  const diff = ioDiffDevices(r.existing, r.record, templates || {});
  const fieldsRows = diff.fields.map(d => `
    <tr>
      <td style="padding:2px 6px; font-family:monospace; font-size:11px;">${escapeHtml(d.field)}</td>
      <td style="padding:2px 6px; background:#fef2f2; color:#991b1b; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.existing)}</td>
      <td style="padding:2px 6px; background:#ecfdf5; color:#065f46; font-family:monospace; font-size:11px; white-space:pre-wrap; word-break:break-word;">${escapeHtml(d.incoming)}</td>
    </tr>
  `).join("");

  const addedHtml = diff.added.map(i => _diffItemHtml(i, "added")).join("");
  const removedHtml = diff.removed.map(i => _diffItemHtml(i, "removed")).join("");
  const changedHtml = diff.changed.map(i => `
    <li>${escapeHtml(i.label)} / ${escapeHtml(i.sec)}: <b>${escapeHtml(i.id)}</b>
      <span class="hint">было: ${escapeHtml(ioShortValue(i.existingValue))} → стало: ${escapeHtml(ioShortValue(i.value))}</span>
    </li>
  `).join("");

  const total = diff.fields.length + diff.added.length + diff.removed.length + diff.changed.length;

  return `
    <details style="margin:4px 0 8px 0;" open>
      <summary style="cursor:pointer; font-size:12px; color:#92400e;">
        Различия: полей ${diff.fields.length}, добавлено ${diff.added.length}, удалено ${diff.removed.length}, изменено ${diff.changed.length}${total === 0 ? " (идентично)" : ""}
      </summary>
      <div style="margin-top:6px;">
        ${diff.fields.length ? `
          <div style="margin-bottom:6px; overflow-x:auto;">
            <table style="border-collapse:collapse; width:100%; font-size:11px;">
              <thead>
                <tr style="background:#eef2f6;">
                  <th style="text-align:left; padding:2px 6px;">поле устройства</th>
                  <th style="text-align:left; padding:2px 6px;">существующий</th>
                  <th style="text-align:left; padding:2px 6px;">загружаемый</th>
                </tr>
              </thead>
              <tbody>${fieldsRows}</tbody>
            </table>
          </div>
        ` : ""}
        ${diff.added.length ? `<div class="hint" style="color:#2e7d32;"><b>Добавлено (${diff.added.length}):</b></div><ul style="margin:2px 0 6px 18px; font-size:12px;">${addedHtml}</ul>` : ""}
        ${diff.removed.length ? `<div class="hint" style="color:#c0392b;"><b>Удалено (${diff.removed.length}):</b></div><ul style="margin:2px 0 6px 18px; font-size:12px;">${removedHtml}</ul>` : ""}
        ${diff.changed.length ? `<div class="hint" style="color:#b7791f;"><b>Изменено (${diff.changed.length}):</b></div><ul style="margin:2px 0 6px 18px; font-size:12px;">${changedHtml}</ul>` : ""}
        ${total === 0 ? `<div class="hint">Записи идентичны.</div>` : ""}
      </div>
    </details>
  `;
}