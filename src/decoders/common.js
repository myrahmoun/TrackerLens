// Helpers shared by decoders.

export const SHA256 = /^[a-f0-9]{64}$/;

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

// "“Pink Tee” ($24.00)", "product #123", or "" if nothing is known.
export function describeProduct({ names = [], ids = [], price = "" }) {
  const what = names.length ? names.map(n => `“${cleanText(n)}”`).join(", ") :
    ids.length ? `product #${ids.join(", #")}` : "";
  return [what, price && (what ? `(${price})` : price)].filter(Boolean).join(" ");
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
