// Pinterest Tag decoder: ct.pinterest.com/v3/ and /user/ requests.
// Several URL parameters hold JSON (ed = event data, ov = page, ad = address/screen, pd = identity);
// they are flattened to dotted keys ("ed.line_items.0.product_name"). Leak shape: see meta.js.

import { SHA256, cleanText, describeProduct, leakCollector, money, shortUrl } from "./common.js";

const EVENTS = {
  addtocart: (p) => `You added ${p} to your cart`,
  viewcontent: (p) => `You viewed ${p}`,
  checkout: (p) => `You bought ${p}`,
  search: (p, d) => `You searched for “${cleanText(d.get("ed.search_query")) || "something"}”`,
  signup: () => "You signed up",
  lead: () => "You submitted a form, such as a sign-up",
  viewcategory: () => "You browsed a product category",
  watchvideo: () => "You watched a video",
};
// pagevisit is only an action when it names a product.
const SILENT_EVENTS = /^(init|pagevisit)$/;

const TECHNICAL = /^(tid|cb|dep|event|stc|ed\.(event_id|currency|np|gtm_version)|pd\.(np|opt_out_type|gtm_version|aem_source\..*)|ad\.(if|mh|is_eu|is_restricted_region|unauthIdDataSource))$/;

function flattenInto(data, value, prefix) {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      flattenInto(data, v, `${prefix}.${k}`);
    }
  } else if (value !== "" && value !== null && value !== undefined) {
    data.set(prefix, String(value));
  }
}

function readPinterestData(record) {
  const data = new Map();
  for (const [k, v] of record.params) {
    if (/^[[{]/.test(v)) {
      try {
        flattenInto(data, JSON.parse(v), k);
        continue;
      } catch { /* not JSON: keep as text */ }
    }
    if (v !== "" && !data.has(k)) {
      data.set(k, v);
    }
  }
  return data;
}

function product(data) {
  const keys = [...data.keys()];
  const field = name => keys.filter(k => new RegExp(`^ed\\.line_items\\.\\d+\\.${name}$`).test(k)).map(k => data.get(k));
  const value = data.get("ed.value") ?? field("product_price")[0];
  return describeProduct({
    names: field("product_name"),
    variants: field("product_variant"),
    ids: field("product_id"),
    price: money(value, data.get("ed.currency") || "USD"),
  });
}

export function decodePinterest(record) {
  let u;
  try {
    u = new URL(record.url);
  } catch {
    return [];
  }
  if (!/^\/(v3|user)\/?$/.test(u.pathname)) {
    return []; // scripts and the tag's helper frame
  }
  const data = readPinterestData(record);
  const leaks = leakCollector("Pinterest", data, TECHNICAL);
  const edKeys = [...data.keys()].filter(k => k.startsWith("ed."));

  // What you did
  const ev = (data.get("event") || "").toLowerCase();
  const p = product(data);
  if (ev === "pagevisit" && p) {
    leaks.add("did", `You viewed ${p}`, "decoded", ["event", ...edKeys]);
  } else if (ev && !SILENT_EVENTS.test(ev)) {
    const describe = EVENTS[ev];
    leaks.add("did",
      describe ? describe(p || "a product", data) : `You did “${data.get("event")}”${p ? `: ${p}` : ""}`,
      describe ? "decoded" : "detected", ["event", ...edKeys]);
  }

  // What you're looking at
  if (data.has("ad.loc")) {
    const title = data.get("ov.page_name");
    leaks.add("looking", `Which page you're on: ${title ? `“${cleanText(title, 80)}”` : shortUrl(data.get("ad.loc"))}`,
      "decoded", ["ad.loc", "ov.page_name", "ov.page_category"]);
  } else if (data.has("ov.page_name")) {
    leaks.add("looking", `Which page you're on: “${cleanText(data.get("ov.page_name"), 80)}”`, "decoded",
      ["ov.page_name", "ov.page_category"]);
  }
  if (data.has("ad.ref")) {
    leaks.add("looking", `The page you came from: ${shortUrl(data.get("ad.ref"))}`, "decoded", ["ad.ref"]);
  }

  // Who you are
  if (data.has("pd.pin_unauth")) {
    leaks.add("identity", "Pinterest's ID for your browser, saved in a cookie on this site so it recognizes you next time",
      "detected", ["pd.pin_unauth"]);
  }
  if (data.has("pd.em")) {
    leaks.add("identity", SHA256.test(data.get("pd.em")) ?
      "Your email address, scrambled (hashed). Pinterest can still match it to your account." :
      "Your email address, unscrambled", "decoded", ["pd.em"]);
  }
  const externalIds = [...data.keys()].filter(k => /^pd\.external_id(\.\d+)?$/.test(k));
  if (externalIds.length) {
    leaks.add("identity", "Your customer ID from this store", "decoded", externalIds);
  }

  return leaks.finish();
}
