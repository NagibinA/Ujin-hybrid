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

export function getTranslation(host, domain, nameKey, lang = "ru") {
  const source = lang === "en" ? host.translationsEn : host.translations;
  if (!nameKey || !source || !source.entity) return "";
  const node = source.entity[domain];
  if (node && node[nameKey] && node[nameKey].name) return node[nameKey].name;
  return "";
}

export function collectKnownSignals(manifest) {
  const map = new Map();

  const add = (signal, role, tplKey) => {
    if (!signal) return;
    const s = String(signal);
    if (!map.has(s)) {
      map.set(s, { signal: s, role: role || "entity", tplKey: tplKey || null });
    }
  };

  if (manifest && manifest._templates) {
    for (const [tplKey, tpl] of Object.entries(manifest._templates)) {
      if (tpl && tpl.signal) {
        add(tpl.signal, tpl.role || "entity", tplKey);
      }
    }
  }

  if (manifest) {
    for (const [key, dev] of Object.entries(manifest)) {
      if (key.startsWith("_") || !dev || typeof dev !== "object") continue;
      const containers = [dev.base];
      for (const v of Object.values(dev.versions || {})) containers.push(v);
      for (const c of containers) {
        if (!c || typeof c !== "object") continue;
        for (const sec of ["sensors", "switches", "binary_sensors", "numbers", "climate", "selects", "buttons", "lights", "valves", "texts", "covers", "meters", "unclear"]) {
          const list = c[sec];
          if (!Array.isArray(list)) continue;
          for (const item of list) {
            if (typeof item === "string") {
              const tpl = manifest._templates && manifest._templates[item];
              if (tpl && tpl.signal) add(tpl.signal, tpl.role || "entity", item);
            } else if (item && item.signal) {
              add(item.signal, item.role || "entity", null);
            }
          }
        }
      }
    }
  }

  const arr = Array.from(map.values());
  arr.sort((a, b) => {
    const ak = a.role === "key" ? 0 : 1;
    const bk = b.role === "key" ? 0 : 1;
    if (ak !== bk) return ak - bk;
    return a.signal.localeCompare(b.signal);
  });
  return arr;
}

export function renderRefKey(host, field, current, knownList, onchangeExpr) {
  const cur = current === undefined || current === null ? "" : String(current);
  const opts = [];
  const hasCur = knownList.some(x => x.signal === cur);
  if (cur && !hasCur) {
    opts.push(`<option value="${esc(cur)}" selected>${esc(cur)} (вручную)</option>`);
  }
  for (const item of knownList) {
    const sel = item.signal === cur ? "selected" : "";
    const mark = item.role === "key" ? " [key]" : "";
    opts.push(`<option value="${esc(item.signal)}" ${sel}>${esc(item.signal + mark)}</option>`);
  }
  if (!cur) {
    opts.unshift(`<option value="" selected>—</option>`);
  }
  return `<select onchange="${onchangeExpr}">${opts.join("")}</select>`;
}

export function translit(s) {
  const map = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i",
    й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t",
    у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "",
    э: "e", ю: "yu", я: "ya",
  };
  return String(s || "").split("").map(ch => {
    const low = ch.toLowerCase();
    if (map[low] !== undefined) {
      const t = map[low];
      return ch === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
    }
    return ch;
  }).join("");
}

export function sanitizeKey(value, upper = false) {
  let s = translit(String(value || "").trim());
  s = s.replace(/[^a-zA-Z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  return upper ? s.toUpperCase() : s.toLowerCase();
}

export function mergedFields(baseFields, item) {
  const out = new Set(Array.isArray(baseFields) ? baseFields : []);
  if (item && typeof item === "object") {
    for (const k of Object.keys(item)) {
      if (k.startsWith("_")) continue;
      out.add(k);
    }
  }
  return Array.from(out);
}

export function templateCategoryError(type, category) {
  if ((type || "") === "sensor" && (category || "") === "config") {
    return `Сенсор нельзя сделать конфигурационной сущностью (category: config). Сенсор может быть основным (main) или диагностическим (diagnostic).`;
  }
  return "";
}