// Google decoder: Google Ads / gtag tags, Google Analytics 4, Floodlight, and cookie syncing.
// Leak shape: see index.js.

import { SHA256, cleanText, describeProduct, leakCollector, money, readData, shortUrl } from "./common.js";

const COMPANY = "Google";

// gtag / Google Analytics event names. `p` = product description, `d` = request data.
const EVENTS = {
  view_item: (p) => `You viewed ${p}`,
  view_item_list: () => "You browsed a list of products",
  select_item: (p) => `You picked ${p} from a list`,
  add_to_cart: (p) => `You added ${p} to your cart`,
  remove_from_cart: (p) => `You removed ${p} from your cart`,
  add_to_wishlist: (p) => `You saved ${p} to your wishlist`,
  view_cart: () => "You looked at your cart",
  begin_checkout: () => "You started checking out",
  add_shipping_info: () => "You entered shipping details",
  add_payment_info: () => "You entered payment details",
  purchase: (p) => `You bought ${p}`,
  search: (p, d) => `You searched for “${cleanText(d.get("ep.search_term") || d.get("search_term")) || "something"}”`,
  view_search_results: (p, d) => EVENTS.search(p, d),
  sign_up: () => "You created an account",
  login: () => "You logged in",
  generate_lead: () => "You submitted a form, such as a sign-up",
  scroll: () => "You scrolled down the page",
  first_visit: () => "This is your first visit to the site (as far as Google can tell)",
};
// Setup and bookkeeping events: not something you did.
const SILENT_EVENTS = /^(page_view|gtag\..*|session_start|user_engagement|conversion|consent_.*)$/;

// Enhanced conversions: `em=tv.1~em.<hash>~pn.<hash>`.
const PERSONAL = {
  em: "email address", pn: "phone number", fn0: "first name", ln0: "last name",
  sa0: "street address", ct0: "city", pc0: "zip code", re0: "country",
};

const TECHNICAL = /^(random|cv|fst|fmt|bg|guid|async|gtm|gcd|dma|tag_exp|rcb|frm|did|gdid|hn|npa|pscdl|ept|rfmt|apvc|scrsrc|lps|rnd|navt|tft|tfd|_gsid|tids|tid|label|ec_mode|oidsrc|_tu|gcl_ctr|emd|gcp|ct_cookie_present|gtm_ee|gclgs|gclst|gcllp|gclsrc|gclaw_src|gad_source|gad_source_src|is_vtc|v|_p|_s|sid|sct|seg|_et|_ee|_dbg|en|data|src|type|cat|ord|num|match_id|google_cm|dc_.*|_dc_test|gcldc_src|epver|rmt_tld|ipr|gcs|gcu|gtb|gap\.gtb|tcfd|fccs|ae|aip|dma_cps|_eu|_prs|ir|gaf|_c|edid|evnid|excid|rdp|hl|gl|ep\.(ads_data_redaction|user_data_mode|shopify_event_name|enable_event_matching_conversions)|e|ers|format|hasfast|authuser|puc_types|pppnc|pnc|\/.*)$/;

const AD_CLICK_KEYS = ["gclid", "gclaw", "gcldc", "wbraid", "gbraid"];

function isHashed(v) {
  return SHA256.test(v) || /^[A-Za-z0-9_-]{43}=?$/.test(v); // hex or base64url SHA-256
}

function parseUrl(record) {
  try {
    return new URL(record.url);
  } catch {
    return null;
  }
}

// "event=view_item;id=123" -> Map
function semicolonPairs(text) {
  const out = new Map();
  for (const part of (text || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) {
      let v = part.slice(i + 1);
      try {
        v = decodeURIComponent(v);
      } catch { /* keep raw */ }
      out.set(part.slice(0, i), v);
    }
  }
  return out;
}

// GA4 item: "id123~nmPink Tee~pr24.00~qt1"
function parseItem(text) {
  const item = {};
  for (const token of text.split("~")) {
    item[token.slice(0, 2)] = token.slice(2);
  }
  return item;
}

// `sdl` (Ads tags): base64 JSON product list, e.g. [{"n":"Sweater","i":"82","o":[{"p":"31.00","cu":"USD"}]}]
function parseSdl(text) {
  try {
    const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
    const list = JSON.parse(atob(b64 + "=".repeat((4 - b64.length % 4) % 4)));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function addPageLeaks(leaks, data, { url, title, referrer }) {
  const urlKey = url.find(k => data.has(k));
  if (urlKey) {
    const titleKey = title.find(k => data.get(k)?.trim());
    leaks.add("looking",
      `Which page you're on: ${titleKey ? `“${cleanText(data.get(titleKey), 80)}”` : shortUrl(data.get(urlKey))}`,
      "decoded", [...url, ...title]);
  }
  const refKey = referrer.find(k => data.has(k));
  if (refKey) {
    leaks.add("looking", `The page you came from: ${shortUrl(data.get(refKey))}`, "decoded", [refKey]);
  }
}

function addAdClickAndBrowserId(leaks, data, browserIdKeys) {
  if (AD_CLICK_KEYS.some(k => data.has(k))) {
    leaks.add("identity", "That you arrived by clicking a Google ad (an ID for that click)", "detected", AD_CLICK_KEYS);
  }
  if (browserIdKeys.some(k => data.has(k))) {
    leaks.add("identity", "Google's ID for your browser, saved in a cookie on this site so it recognizes you next time",
      "detected", browserIdKeys);
  }
}

// cm.g.doubleclick.net/pixel: another company hands Google its ID for you.
function decodeCookieSync(record) {
  const data = readData(record);
  const leaks = leakCollector(COMPANY, data, TECHNICAL);
  const partner = data.get("google_nid") || "another tracking company";
  leaks.add("identity",
    `Google and “${partner}” swapped their IDs for you (“cookie syncing”), so they can combine what each knows about you`,
    "detected", [...data.keys()]);
  return leaks.finish();
}

// Floodlight: data is packed into the path, e.g. /activity;src=1;type=x;u14=...;gclaw=...
function decodeFloodlight(record) {
  const data = semicolonPairs(record.url.slice(record.url.indexOf(";") + 1));
  const leaks = leakCollector(COMPANY, data, TECHNICAL);

  // `cost` comes with purchases but also with other tags (e.g. add to cart): only call it a purchase
  // when the tag's own names say so.
  if (Number(data.get("cost")) > 0) {
    const amount = money(data.get("cost"));
    const isPurchase = /(purch|sale|order|conf|thank|checkout)/i.test(`${data.get("type")} ${data.get("cat")}`);
    leaks.add("did", isPurchase ? `You made a purchase (${amount})` : `A shopping amount: ${amount}`,
      isPurchase ? "decoded" : "detected", ["cost", "qty", "type", "cat"]);
  }
  // u1, u2, … are custom fields each store defines for itself.
  const custom = [...data.keys()].filter(k => /^u\d+$/.test(k));
  const pageKey = custom.find(k => /^https?:\/\//.test(data.get(k)));
  const seenWords = new Set();
  const words = custom.filter(k => k !== pageKey && /[a-z]/i.test(data.get(k)) &&
    !/^(true|false|null|undefined)$/i.test(data.get(k)) && !seenWords.has(cleanText(data.get(k)).toLowerCase()) && seenWords.add(cleanText(data.get(k)).toLowerCase()));
  addPageLeaks(leaks, data, { url: [pageKey, "~oref"].filter(Boolean), title: [], referrer: ["ref"] });
  if (words.length) {
    leaks.add("looking",
      `Details this store chose to send: ${words.map(k => `“${cleanText(data.get(k))}”`).join(", ")}`,
      "detected", custom.filter(k => k !== pageKey));
  }
  addAdClickAndBrowserId(leaks, data, ["auiddc"]);
  return leaks.finish();
}

// Google Ads / gtag tags and Google Analytics 4 (/g/collect).
function decodeTag(record, isAnalytics) {
  const data = readData(record);
  if (!data.size) {
    return [];
  }
  const leaks = leakCollector(COMPANY, data, TECHNICAL);
  const extra = semicolonPairs(data.get("data")); // Ads: data=event=view_item;id=123

  // What you did
  const ev = data.get("en") || extra.get("event");
  if (ev && !SILENT_EVENTS.test(ev)) {
    const items = [...data.keys()].filter(k => /^pr\d+$/.test(k)).map(k => parseItem(data.get(k)));
    const ids = items.map(i => i.id).filter(Boolean);
    if (!ids.length && (extra.get("id") || data.get("ep.ecomm_prodid"))) {
      ids.push(extra.get("id") || data.get("ep.ecomm_prodid"));
    }
    const value = data.get("epn.value") ?? data.get("ep.value") ?? data.get("value") ?? items[0]?.pr;
    const p = describeProduct({
      names: items.filter(i => i.nm).map(i => i.nm),
      variants: items.filter(i => i.nm).map(i => i.va),
      ids,
      price: money(value, data.get("cu") || data.get("currency_code") || "USD"),
    });
    const describe = EVENTS[ev];
    leaks.add("did",
      describe ? describe(p || "a product", data) : `You did “${ev}”${p ? `: ${p}` : ""}`,
      describe ? "decoded" : "detected",
      ["en", "data", "epn.value", "ep.value", "value", "cu", "currency_code", "ep.search_term", "search_term", "ep.ecomm_prodid",
        ...[...data.keys()].filter(k => /^pr\d+$/.test(k))]);
  }

  const cartTotal = data.get("ep.cart_total") ?? data.get("epn.ecomm_totalvalue");
  if (Number(cartTotal) > 0) {
    leaks.add("did", `Your cart total: ${money(cartTotal, data.get("cu") || "USD")}`, "decoded",
      ["ep.cart_total", "epn.ecomm_totalvalue"]);
  }

  // What you're looking at
  addPageLeaks(leaks, data, { url: ["dl", "url", "top", "dp"], title: ["dt", "tiba"], referrer: ["dr", "ref"] });
  if (data.has("sdl")) {
    const products = parseSdl(data.get("sdl"));
    const first = products[0]?.o?.[0];
    const p = describeProduct({
      names: products.map(x => x.n).filter(Boolean),
      ids: products.map(x => x.i).filter(Boolean),
      price: first ? money(first.p, first.cu || "USD") : "",
    });
    if (p) {
      leaks.add("looking", `The product on this page: ${p}`, "decoded", ["sdl"]);
    }
  }

  // Who you are
  addAdClickAndBrowserId(leaks, data, ["auid"]);
  if ((isAnalytics && data.has("cid")) || data.has("gacid")) { // Ads tags carry it as gacid
    leaks.add("identity", "Google Analytics' ID for your browser, saved in a cookie on this site",
      "detected", isAnalytics ? ["cid"] : ["gacid"]);
  }
  const visitorKey = ["up.visitor_type", "ep.visitor_type"].find(k => data.has(k));
  if (visitorKey) {
    leaks.add("identity", `What kind of visitor you are: “${cleanText(data.get(visitorKey).replace(/_/g, " "), 30)}”`,
      "decoded", ["up.visitor_type", "ep.visitor_type"]);
  }
  if (data.has("ep.new_customer")) {
    const isNew = /^(1|true)$/i.test(data.get("ep.new_customer"));
    leaks.add("identity", `Whether you're a new customer of this store (it said: ${isNew ? "yes" : "no"})`,
      "decoded", ["ep.new_customer"]);
  }
  if (isAnalytics && data.has("uid")) {
    leaks.add("identity", "This store's own ID for you", "decoded", ["uid"]);
  }
  if (data.has("em")) {
    const personal = new Map(data.get("em").split("~").map(t => [t.slice(0, t.indexOf(".")), t.slice(t.indexOf(".") + 1)]));
    let any = false;
    for (const [code, label] of Object.entries(PERSONAL)) {
      if (personal.has(code)) {
        any = true;
        leaks.add("identity", isHashed(personal.get(code)) ?
          `Your ${label}, scrambled (hashed). Google can still match it to your account.` :
          `Your ${label}, unscrambled`, "decoded", ["em"]);
      }
    }
    if (!any) {
      leaks.skip("em"); // only a version marker such as "tv.1"
    }
  }

  return leaks.finish();
}

export function decodeGoogle(record) {
  const u = parseUrl(record);
  if (!u || /\.js$/.test(u.pathname) || u.pathname === "/gtag/js") {
    return []; // loading Google's scripts sends nothing about you
  }
  if (u.hostname === "cm.g.doubleclick.net" && u.pathname === "/pixel") {
    return decodeCookieSync(record);
  }
  if (u.hostname === "accounts.google.com" && u.pathname.startsWith("/gsi/")) {
    // "Sign in with Google" asks Google whether this browser is logged in to a Google account.
    return [{ company: COMPANY, kind: "identity", certainty: "detected", fields: [...readData(record)],
      text: "Whether you're signed in to a Google account (checked for “Sign in with Google”)" }];
  }
  if (/\.fls\.doubleclick\.net$/.test(u.hostname) ||
      (u.hostname === "ad.doubleclick.net" && u.pathname.startsWith("/activity")) ||
      u.pathname.startsWith("/ddm/fls/") || u.pathname.startsWith("/ddm/activity/")) {
    return decodeFloodlight(record);
  }
  const isAnalytics = /\/g\/(s\/)?collect$/.test(u.pathname);
  const lines = record.body?.kind === "text" ? record.body.value.split("\n").filter(l => /^\w[\w.]*=/.test(l)) : [];
  if (!lines.length) {
    return decodeTag(record, isAnalytics);
  }
  // Google Analytics batches several events in the body, one per line; each shares the URL's parameters.
  const all = lines.flatMap((line) => {
    const params = new Map(record.params);
    new URLSearchParams(line).forEach((v, k) => params.set(k, v));
    return decodeTag({ ...record, params: [...params], body: null }, isAnalytics);
  });
  return [...new Map(all.map(l => [`${l.kind}|${l.text}`, l])).values()];
}
