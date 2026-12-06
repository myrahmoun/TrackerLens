// ID detector: finds the same identifier sent to more than one company, and IDs taken from the
// site's own cookies. No browser APIs.
//
// Shared IDs get readable names from the fields they were sent in (e.g. external_id -> customer ID).

import { estimateMaxEntropy } from "../vendor/privacybadger/entropy.js";
import { SHA256, sentValues } from "./common.js";
import { DECODED_COMPANIES, companyOf } from "./companies.js";

const MIN_LENGTH = 12;
const MIN_BITS = 50; // above 13-digit timestamps (~43 bits) and short product codes

const tokenCache = new WeakMap();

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
// Product codes and SKUs describe what you looked at, not you (the decoders report products).
const PRODUCT_FIELD = /(product|sku|item|content_?ids?|prodid|ecode|line_items)/i;
const split = text => text.split(/[^A-Za-z0-9_-]+/);

// For one request: ID-like pieces of what it sent ({ token, field, value }), and pieces of any
// web address inside it (those describe a page, not you). Cached per record.
function idTokens(record) {
  if (tokenCache.has(record)) {
    return tokenCache.get(record);
  }
  const tokens = [];
  const urlTokens = new Set(split(record.topUrl || "").map(t => t.toLowerCase()));
  for (const [field, value] of sentValues(record)) {
    if (value.length > 2000) {
      continue; // page content, not an identifier
    }
    for (const url of value.match(URL_IN_TEXT) || []) {
      split(url).forEach(t => urlTokens.add(t.toLowerCase()));
    }
    if (!COMPACT.test(value) || ISO_DATE.test(value) || ACCOUNT_ID.test(value) || PAGE_ELEMENT_FIELD.test(field) ||
        PRODUCT_FIELD.test(field)) {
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
  [/(tracking_unique|_shopify_y|unique_token)/i, site => `${site}'s visitor ID for you (from Shopify)`],
  [/(^|[._])(ecid|mcid|mid)$/i, () => "Adobe's ID for your browser"],
  [/(appnxs|adnxs|xandr)/i, () => "AppNexus (Xandr)'s ID for your browser, used in ad auctions"],
];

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

// One company on several domains with the same name (tpmn.io, tpmn.co.kr) counts once.
function sameNameOnce(companies) {
  const byName = new Map();
  companies.forEach(c => byName.has(c.split(".")[0]) || byName.set(c.split(".")[0], c));
  return [...byName.values()];
}

// The four decoded companies first, then the rest alphabetically.
const byImportance = (a, b) => (DECODED_COMPANIES.has(b) - DECODED_COMPANIES.has(a)) || a.localeCompare(b);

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
      if (urlTokens.has(token.toLowerCase())) {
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
    const companies = sameNameOnce([...byCompany.keys()]).sort(byImportance);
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
    } else if (companies.length >= 2 || (cookie && !DECODED_COMPANIES.has(companies[0]))) {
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

