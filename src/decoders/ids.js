// ID detector: finds the same identifier sent to more than one company, and IDs taken from the
// site's own cookies. No browser APIs.
//
// Shared IDs get readable names from the fields they were sent in (e.g. external_id -> customer ID).

import { getBaseDomain } from "../vendor/privacybadger/basedomain.js";
import { estimateMaxEntropy } from "../vendor/privacybadger/entropy.js";
import mdfp from "../vendor/privacybadger/multiDomainFirstParties.js";

const DECODED = new Set(["Meta", "Google", "TikTok", "Pinterest"]);
const MIN_LENGTH = 12;
const MIN_BITS = 50; // above 13-digit timestamps (~43 bits) and short product codes

const tokenCache = new WeakMap();

// Domains owned by the same company count as one (e.g. t.co and twitter.com -> x.com).
const owner = new Map(mdfp.multiDomainFirstPartiesArray.flatMap(group => group.map(d => [d, group[0]])));

// Readable names for hosting domains that say nothing on their own.
const FRIENDLY = { "on.aws": "a server on Amazon's cloud (on.aws)" };

function companyOf(record) {
  if (DECODED.has(record.company)) {
    return record.company;
  }
  const base = getBaseDomain(record.trackerHost);
  const name = owner.get(base) || base;
  return FRIENDLY[name] || name;
}

// Every [field, value] a request sent: URL parameters, form/JSON body, ;key=value path segments.
function sentValues(record) {
  const out = [...(record.params || [])];
  const path = (record.url || "").split("?")[0];
  for (const part of path.split(";").slice(1)) {
    const i = part.indexOf("=");
    if (i > 0) {
      out.push([part.slice(0, i), part.slice(i + 1)]);
    }
  }
  const body = record.body;
  if (body?.kind === "form") {
    body.value.forEach(([k, vs]) => vs.forEach(v => out.push([k, v])));
  } else if (body?.kind === "text") {
    let json;
    try {
      json = JSON.parse(body.value);
    } catch {
      out.push(["body", body.value]);
    }
    const walk = (v, key) => {
      if (v && typeof v === "object") {
        Object.entries(v).forEach(([k, x]) => walk(x, key ? `${key}.${k}` : k));
      } else if (v !== null && v !== undefined) {
        out.push([key, String(v)]);
      }
    };
    walk(json, "");
  }
  return out;
}

// IDs are long, random-looking, and contain digits (hashes, UUIDs, random numbers); words and CSS names don't.
const looksLikeId = t => t.length >= MIN_LENGTH && (t.match(/\d/g) || []).length >= 2 &&
  estimateMaxEntropy(t) >= MIN_BITS;

// Web addresses and page paths ("/browse/x?id=1") describe pages, not you.
const URL_IN_TEXT = /(https?:\/\/|(^|[\s"'=])\/)[^\s"'<>]+/g;
// A compact value such as "fb.1.1796060785510.1199266936": no spaces, markup or JSON.
const COMPACT = /^[\w.:|~-]{1,200}$/;
const ISO_DATE = /^\d{4}-\d\d-\d\dT/;
// Tag and account IDs (the store's, not yours), e.g. AW-1069567947, G-ABC123, GTM-XYZ.
const ACCOUNT_ID = /^(AW|G|GT|GTM|DC|UA)-[\w-]+$/;
// Fields describing page elements (click trackers), not you.
const PAGE_ELEMENT_FIELD = /(attributes|button|target|selector|xpath|class|element|nearestId|innerText)/i;
const split = text => text.split(/[^A-Za-z0-9_-]+/);

// For one request: ID-like pieces of what it sent ({ token, field, value }), and pieces of any
// web address inside it (those describe a page, not you). Cached per record.
function idTokens(record) {
  if (tokenCache.has(record)) {
    return tokenCache.get(record);
  }
  const tokens = [];
  const urlTokens = new Set(split(record.topUrl || ""));
  for (const [field, value] of sentValues(record)) {
    if (value.length > 2000) {
      continue; // page content, not an identifier
    }
    for (const url of value.match(URL_IN_TEXT) || []) {
      split(url).forEach(t => urlTokens.add(t));
    }
    if (!COMPACT.test(value) || ISO_DATE.test(value) || ACCOUNT_ID.test(value) || PAGE_ELEMENT_FIELD.test(field)) {
      continue;
    }
    for (const token of new Set([value, ...split(value)])) {
      if (looksLikeId(token)) {
        tokens.push({ token, field, value });
      }
    }
  }
  const result = { tokens, urlTokens };
  tokenCache.set(record, result);
  return result;
}

// Readable name for an ID, from the fields it was sent in (first match wins).
const ID_NAMES = [
  [/external_id/i, site => `Your customer ID from ${site}`],
  [/(^|[[._])(em|email)\]?$/i, () => "Your email address"],
  [/(^|[[._])(ph|phone|phone_number)\]?$/i, () => "Your phone number"],
  [/(^|[[._])_?fbp\]?$/i, () => "Meta's ID for your browser"],
  [/(_ttp|anonymous_id)/i, () => "TikTok's ID for your browser"],
  [/pin_unauth/i, () => "Pinterest's ID for your browser"],
  [/(gclid|gclaw|gcldc)/i, () => "Google's ID for your ad click"],
  [/(^|[._])(_ga|cid|client_id)$/i, () => "Google Analytics' ID for your browser"],
  [/tealium.*(vid|visitor)/i, site => `${site}'s visitor ID for you`],
];
const SHA256 = /^[a-f0-9]{64}$/;

function nameId(token, fieldNames, cookie, site) {
  const keys = [...fieldNames, cookie?.name || ""];
  const match = ID_NAMES.find(([re]) => keys.some(k => re.test(k)));
  let label = match ? match[1](site) : "An ID for you";
  if (SHA256.test(token)) {
    label += " (scrambled)";
  }
  if (cookie) {
    label += ` (cookie “${cookie.name}”)`;
  }
  return label;
}

// The four decoded companies first, then the rest alphabetically.
const byImportance = (a, b) => (DECODED.has(b) - DECODED.has(a)) || a.localeCompare(b);

function cookieFor(token, siteCookies) {
  return siteCookies.find(c => c.value.length >= MIN_LENGTH && (c.value.includes(token) || token.includes(c.value)));
}

/**
 * IDs shared between companies (or taken from the site's cookies), and per-event codes.
 * @param {object[]} requests  recorded requests for one site visit
 * @param {{site?: string, siteCookies?: {name: string, value: string}[]}} options
 * @returns {{ids: {label, companies, certainty, fields}[], events: {count, companies, fields} | null}}
 */
export function findLinks(requests, { site = "this site", siteCookies = [] } = {}) {
  // token -> Map(company -> { fields: Map(field -> value), pages: Set })
  const seen = new Map();
  const urlTokens = new Set();
  requests.forEach(r => idTokens(r).urlTokens.forEach(t => urlTokens.add(t)));
  for (const r of requests) {
    const company = companyOf(r);
    const page = (r.topUrl || "").split("#")[0];
    for (const { token, field, value } of idTokens(r).tokens) {
      if (urlTokens.has(token)) {
        continue; // part of a web address, not an ID for you
      }
      if (!seen.has(token)) {
        seen.set(token, new Map());
      }
      const byCompany = seen.get(token);
      if (!byCompany.has(company)) {
        byCompany.set(company, { fields: new Map(), pages: new Set() });
      }
      byCompany.get(company).fields.set(field, value);
      byCompany.get(company).pages.add(page);
    }
  }

  const companiesOf = new Map([...seen].map(([t, m]) => [t, [...m.keys()].sort().join("|")]));
  // Part of a longer value sent to the same companies (e.g. "123" inside "fb.1.1796.123"): same ID.
  const isPartOfLonger = token => [...seen.keys()].some(other =>
    other !== token && other.length > token.length && other.includes(token) &&
    companiesOf.get(other) === companiesOf.get(token));

  const ids = [];
  const events = { count: 0, companies: new Set(), fields: [] };
  for (const [token, byCompany] of seen) {
    const companies = [...byCompany.keys()].sort(byImportance);
    const cookie = cookieFor(token, siteCookies);
    const fieldNames = [...byCompany.values()].flatMap(e => [...e.fields.keys()]);
    const fields = [...byCompany].flatMap(([c, e]) => [...e.fields].map(([k, v]) => [`${c}: ${k}`, v]));
    if (cookie) {
      fields.push([`${site} cookie: ${cookie.name}`, cookie.value]);
    }
    if ((companies.length >= 2 || cookie) && isPartOfLonger(token)) {
      continue;
    }

    const pages = new Set([...byCompany.values()].flatMap(e => [...e.pages]));
    if (companies.length >= 2 && pages.size < 2 && !cookie) {
      // Seen on one page only: a code for one event (e.g. a product view), not an ID for you.
      events.count++;
      companies.forEach(c => events.companies.add(c));
      events.fields.push(...fields);
    } else if (companies.length >= 2 || (cookie && !DECODED.has(companies[0]))) {
      // Several companies, or an undecoded tracker reading the site's cookie
      // (the decoders already explain the four companies' own cookies).
      ids.push({ label: nameId(token, fieldNames, cookie, site), companies, certainty: "detected", fields });
    }
  }
  ids.sort((a, b) => b.companies.length - a.companies.length);
  return {
    ids,
    events: events.count ? { ...events, companies: [...events.companies].sort(byImportance) } : null,
  };
}

// Company name for a request, as used in links (owners merged, friendly names).
export { companyOf };
