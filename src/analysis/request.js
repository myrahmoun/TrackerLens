// Reading what a recorded request sent: URL, parameters, form and JSON bodies.

import { estimateMaxEntropy } from "../vendor/privacybadger/entropy.js";

export const SHA256 = /^[a-f0-9]{64}$/;
export const EMAIL = /^[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i;

// SHA-256 in hex or base64url: how trackers scramble personal data before sending it.
export function isHashed(value) {
  return SHA256.test(value) || /^[A-Za-z0-9_-]{43}=?$/.test(value);
}

// IDs are long, random-looking, and contain digits (hashes, UUIDs, random numbers); words, CSS
// names, version numbers and timestamps (13 digits, ~43 bits) aren't.
export const MIN_ID_LENGTH = 12;
const MIN_ID_BITS = 50;
export const looksLikeId = t => t.length >= MIN_ID_LENGTH && (t.match(/\d/g) || []).length >= 2 &&
  estimateMaxEntropy(t) >= MIN_ID_BITS;
// "fb.1.1796.99:x" -> ["fb", "1", "1796", "99", "x"]
export const idPieces = text => text.split(/[^A-Za-z0-9_-]+/);
// Tag and account IDs (the store's, not yours), e.g. AW-1069567947, G-ABC123, GTM-XYZ.
export const ACCOUNT_ID = /^(AW|G|GT|GTM|DC|UA)-[\w-]+$/;

export function parseUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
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

// Every [field, value] a request sent: URL parameters, form/JSON body, ;key=value path segments.
// JSON inside a parameter or body is opened up ("ad" = {"loc": …} -> ["ad.loc", …]).
export function sentValues(record) {
  const out = [];
  const add = (key, value) => {
    const json = /^[[{]/.test(value) && parseJson(value);
    if (json && typeof json === "object") {
      out.push(...flatten(json, key));
    } else {
      out.push([key, String(value)]);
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

// Does the request carry anything about you? Yes if it has a body, cookies, or something the
// decoders explained (record.leaks), or sends a web address, an email address or an ID-like value.
// No for plain downloads: a file with at most settings such as ?v=3 or ?width=800.
export function sendsData(record) {
  if (record.body || record.cookies?.length || record.leaks?.length) {
    return true;
  }
  return sentValues(record).some(([, v]) => /^https?:\/\//i.test(v) || EMAIL.test(v) ||
    (!ACCOUNT_ID.test(v) && idPieces(v).some(looksLikeId)));
}
