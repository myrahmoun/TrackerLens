// Pinterest Tag decoder: ct.pinterest.com/v3/ and /user/ requests.
// Several URL parameters hold JSON (ed = event data, ov = page, ad = address/screen, pd = identity);
// they are flattened to dotted keys ("ed.line_items.0.product_name").

import { leakCollector } from "../leaks.js";
import { flatten, parseJson, parseUrl } from "../request.js";
import { browserIdText, describeEvent, describeProduct, money, describePage, personalText, referrerText, searchText }
  from "../wording.js";

const COMPANY = "Pinterest";

const EVENTS = {
  addtocart: p => `You added ${p} to your cart`,
  viewcontent: p => `You viewed ${p}`,
  checkout: p => `You bought ${p}`,
  search: (p, d) => searchText(d.get("ed.search_query")),
  signup: () => "You signed up",
  lead: () => "You submitted a form, such as a sign-up",
  viewcategory: () => "You browsed a product category",
  watchvideo: () => "You watched a video",
};
// pagevisit is only an action when it names a product.
const SILENT_EVENTS = /^(init|pagevisit)$/;

const TECHNICAL = /^(tid|cb|dep|event|stc|ed\.(event_id|currency|np|gtm_version)|pd\.(np|opt_out_type|gtm_version|aem_source\..*)|ad\.(if|mh|is_eu|is_restricted_region|unauthIdDataSource))$/;

function readPinterestData(record) {
  const data = new Map();
  for (const [k, v] of record.params) {
    const json = /^[[{]/.test(v) && parseJson(v);
    if (json && typeof json === "object") {
      flatten(json, k, data);
    } else if (v !== "" && !data.has(k)) {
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
  if (!/^\/(v3|user)\/?$/.test(parseUrl(record.url)?.pathname)) {
    return []; // scripts and the tag's helper frame
  }
  const data = readPinterestData(record);
  const leaks = leakCollector(COMPANY, data, TECHNICAL);
  const edKeys = [...data.keys()].filter(k => k.startsWith("ed."));

  // What you did
  const event = data.get("event") || "";
  const ev = event.toLowerCase();
  const p = product(data);
  if ((ev && !SILENT_EVENTS.test(ev)) || (ev === "pagevisit" && p.text)) {
    // A page visit that names a product is a product view.
    const name = ev === "pagevisit" ? "viewcontent" : ev;
    const { text, certainty, ...about } = describeEvent(EVENTS, name, p, data, { shownName: event });
    leaks.add("did", text, certainty, ["event", ...edKeys], about);
  }

  // What you're looking at
  if (data.has("ad.loc") || data.has("ov.page_name")) {
    const page = describePage(data.get("ad.loc"), data.get("ov.page_name"));
    leaks.add("looking", page.text, "decoded", ["ad.loc", "ov.page_name", "ov.page_category"], page);
  }
  if (data.has("ad.ref")) {
    leaks.add("looking", referrerText(data.get("ad.ref")), "decoded", ["ad.ref"]);
  }

  // Who you are
  if (data.has("pd.pin_unauth")) {
    leaks.add("identity", browserIdText(COMPANY), "detected", ["pd.pin_unauth"]);
  }
  if (data.has("pd.em")) {
    leaks.add("identity", personalText("email address", data.get("pd.em"), COMPANY), "decoded", ["pd.em"]);
  }
  const externalIds = [...data.keys()].filter(k => /^pd\.external_id(\.\d+)?$/.test(k));
  if (externalIds.length) {
    leaks.add("identity", "Your customer ID from this store", "decoded", externalIds);
  }

  return leaks.finish();
}
