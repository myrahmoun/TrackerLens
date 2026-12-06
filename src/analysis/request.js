// Helpers shared by decoders.

export const SHA256 = /^[a-f0-9]{64}$/;
export const EMAIL = /^[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i;

// Collapse whitespace and cap length (scraped text can contain line breaks and leftovers).
export function cleanText(text, max = 60) {
  const t = (text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function shortUrl(url) {
  try {
    const u = new URL(url);
    return u.hostname + u.pathname;
  } catch {
    return url;
  }
}

export function money(value, currency = "USD") {
  const n = Number(value);
  if (value === undefined || value === null || value === "" || Number.isNaN(n)) {
    return "";
  }
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  } catch {
    return String(n);
  }
}

// "“Pink Tee” (Pink / M) ($24.00)", "product #123", "an item ($24.00)", or "" if nothing is known.
// `variants` line up with `names` (size, color…). A zero price says nothing and is left out.
export function describeProduct({ names = [], ids = [], variants = [], price = "" }) {
  const named = names.map((n, i) => `“${cleanText(n)}”${variants[i] ? ` (${cleanText(variants[i], 40)})` : ""}`);
  const what = named.length ? named.join(", ") : ids.length ? `product #${ids.join(", #")}` : "";
  const cost = /^\D*0(\.0+)?$/.test(price) ? "" : price;
  return what ? [what, cost && `(${cost})`].filter(Boolean).join(" ") : cost ? `an item (${cost})` : "";
}

// Nested JSON as dotted keys: {"a": {"b": 1}} -> "a.b" = "1". Empty values say nothing and are skipped.
export function flatten(value, prefix = "", out = new Map()) {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (prefix && value !== "" && value !== null && value !== undefined) {
    out.set(prefix, String(value));
  }
  return out;
}

// URL parameters plus form-body fields as one Map. First value wins.
export function readData(record) {
  const data = new Map();
  for (const [k, v] of record.params || []) {
    if (!data.has(k)) {
      data.set(k, v);
    }
  }
  if (record.body?.kind === "form") {
    for (const [k, vs] of record.body.value) {
      if (!data.has(k)) {
        data.set(k, vs[0]);
      }
    }
  }
  return data;
}

// Collects leaks for one request and tracks which fields were explained.
// `technical` matches field names that are plumbing, not information about you.
export function leakCollector(company, data, technical) {
  const used = new Set();
  const leaks = [];
  return {
    add(kind, text, certainty, keys) {
      const fields = keys.filter(k => data.has(k)).map(k => [k, data.get(k)]);
      fields.forEach(([k]) => used.add(k));
      leaks.push({ company, kind, text, certainty, fields });
    },
    // Mark fields as explained without showing them (e.g. an empty marker).
    skip: (...keys) => keys.forEach(k => used.add(k)),
    finish() {
      const rest = [...data.keys()].filter(k => !used.has(k) && !technical.test(k));
      if (rest.length) {
        leaks.push({
          company, kind: "other", certainty: "unrecognized",
          text: `${rest.length} other detail${rest.length > 1 ? "s" : ""} we can't interpret yet`,
          fields: rest.map(k => [k, data.get(k)]),
        });
      }
      return leaks;
    },
  };
}

// Every [field, value] a request sent: URL parameters, form/JSON body, ;key=value path segments.
// JSON inside a parameter or body is opened up ("ad" = {"loc": …} -> ["ad.loc", …]).
export function sentValues(record) {
  const out = [];
  const add = (key, value) => {
    if (typeof value === "string" && /^[[{]/.test(value)) {
      try {
        return walk(JSON.parse(value), key);
      } catch { /* not JSON */ }
    }
    out.push([key, String(value)]);
  };
  const walk = (v, key) => {
    if (v && typeof v === "object") {
      Object.entries(v).forEach(([k, x]) => walk(x, key ? `${key}.${k}` : k));
    } else if (v !== null && v !== undefined) {
      out.push([key, String(v)]);
    }
  };
  (record.params || []).forEach(([k, v]) => add(k, v));
  const path = (record.url || "").split("?")[0];
  for (const part of path.split(";").slice(1)) {
    const i = part.indexOf("=");
    if (i > 0) {
      add(part.slice(0, i), part.slice(i + 1));
    }
  }
  const body = record.body;
  if (body?.kind === "form") {
    body.value.forEach(([k, vs]) => vs.forEach(v => add(k, v)));
  } else if (body?.kind === "text") {
    add("body", body.value);
  }
  return out;
}
