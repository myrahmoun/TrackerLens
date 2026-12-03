// TikTok Pixel decoder: JSON bodies sent to analytics.tiktok.com/api/v2/pixel*.
// Leak shape: see meta.js. JSON is flattened to dotted keys ("properties.content_name")
// so the raw fields read the same as other trackers'.

import { SHA256, cleanText, describeProduct, leakCollector, money, shortUrl } from "./common.js";

const EVENTS = {
  ViewContent: (p) => `You viewed ${p}`,
  AddToCart: (p) => `You added ${p} to your cart`,
  AddToWishlist: (p) => `You saved ${p} to your wishlist`,
  InitiateCheckout: () => "You started checking out",
  AddPaymentInfo: () => "You entered payment details",
  PlaceAnOrder: (p) => `You placed an order for ${p}`,
  CompletePayment: (p) => `You bought ${p}`,
  Purchase: (p) => `You bought ${p}`,
  Search: (p, d) => `You searched for “${cleanText(d.get("properties.query")) || "something"}”`,
  SubmitForm: () => "You submitted a form",
  CompleteRegistration: () => "You created an account",
  Subscribe: () => "You subscribed",
  Contact: () => "You contacted the business",
  ClickButton: () => "You clicked a button",
  EngagedSession: () => "That you were actively browsing (TikTok calls this an “engaged session”)",
};
const SILENT_EVENTS = /^(Pageview|PageView|LandingPageView|EnrichIpv6|EnrichAM)$/; // Enrich*: identity top-ups

// Only `properties.*` (what the store chose to send) can be "unexplained"; the rest is pixel plumbing.
const TECHNICAL = /^(?!properties\.)/;

function flatten(value, prefix = "", out = new Map()) {
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (prefix) {
    out.set(prefix, value === null || value === undefined ? "" : String(value));
  }
  return out;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function productFromProperties(data) {
  const keys = [...data.keys()];
  const names = keys.filter(k => /^properties\.(contents\.\d+\.)?content_name$/.test(k)).map(k => data.get(k));
  const ids = keys.filter(k => /^properties\.(contents\.\d+\.)?content_id$/.test(k)).map(k => data.get(k));
  const value = data.get("properties.value") ?? data.get("properties.contents.0.price");
  return describeProduct({ names, ids, price: money(value, data.get("properties.currency") || "USD") });
}

// "Metadata" action: TikTok copies the page's structured product data (JSON-LD).
function productFromJsonLd(text) {
  const list = parseJson(text);
  const product = (Array.isArray(list) ? list : [list]).find(x => x && x["@type"] === "Product");
  if (!product) {
    return "";
  }
  const offer = [].concat(product.offers || [])[0] || {};
  return describeProduct({
    names: product.name ? [product.name] : [],
    price: money(offer.price ?? offer.lowPrice, offer.priceCurrency || "USD"),
  });
}

function identityText(label, value) {
  return SHA256.test(value) ?
    `Your ${label}, scrambled (hashed). TikTok can still match it to your account.` :
    `Your ${label}, unscrambled`;
}

export function decodeTikTok(record) {
  let u;
  try {
    u = new URL(record.url);
  } catch {
    return [];
  }
  const isPixel = /^\/api\/v2\/pixel(\/|$)/.test(u.pathname);
  const isIpv6 = u.pathname === "/ipv6/enrich_ipv6";
  const body = record.body?.kind === "text" && parseJson(record.body.value);
  if (!(isPixel || isIpv6) || !body) {
    return []; // scripts and diagnostics
  }
  const data = flatten(body);
  const leaks = leakCollector("TikTok", data, TECHNICAL);
  const propertyKeys = [...data.keys()].filter(k => k.startsWith("properties."));

  // What you did
  const ev = data.get("event");
  if (ev && !SILENT_EVENTS.test(ev)) {
    const describe = EVENTS[ev];
    const p = productFromProperties(data);
    leaks.add("did",
      describe ? describe(p || "a product", data) : `You did “${ev}”${p ? `: ${p}` : ""}`,
      describe ? "decoded" : "detected", ["event", ...propertyKeys]);
  }
  const action = data.get("action");
  if (action === "Click") {
    const text = cleanText(data.get("auto_collected_properties.trigger_element.inner_text"));
    leaks.add("did", text ? `You clicked “${text}”` : "You clicked something on the page", "decoded",
      ["action", ...[...data.keys()].filter(k => k.startsWith("auto_collected_properties."))]);
  }

  // What you're looking at
  if (data.has("context.page.url")) {
    leaks.add("looking", `Which page you're on: ${shortUrl(data.get("context.page.url"))}`, "decoded", ["context.page.url"]);
  }
  if (data.get("context.page.referrer")) {
    leaks.add("looking", `The page you came from: ${shortUrl(data.get("context.page.referrer"))}`, "decoded",
      ["context.page.referrer"]);
  }
  if (action === "Metadata") {
    const p = productFromJsonLd(data.get("auto_collected_properties.content_data.json_ld"));
    if (p) {
      leaks.add("looking", `The product on this page: ${p} (copied from the page automatically)`, "decoded",
        ["auto_collected_properties.content_data.json_ld"]);
    }
  }

  // Who you are
  if (data.get("context.user.anonymous_id")) {
    leaks.add("identity", "TikTok's ID for your browser, saved in a cookie on this site so it recognizes you next time",
      "detected", ["context.user.anonymous_id"]);
  }
  if (data.get("context.ad.callback")) {
    leaks.add("identity", "That you arrived by clicking a TikTok ad (an ID for that click)", "detected", ["context.ad.callback"]);
  }
  const personal = { external_id: "customer ID from this store", email: "email address", phone_number: "phone number" };
  for (const [field, label] of Object.entries(personal)) {
    const v = data.get(`context.user.${field}`);
    if (v) {
      leaks.add("identity", identityText(label, v), "decoded", [`context.user.${field}`]);
    }
  }
  for (const [kind, label] of [["email", "email address"], ["phone", "phone number"]]) {
    const status = data.get(`signal_diagnostic_labels.raw_auto_${kind}.label`);
    if (status && status !== "missing") {
      leaks.add("identity", `TikTok's pixel searched this page for your ${label} and found one`, "detected",
        [`signal_diagnostic_labels.raw_auto_${kind}.label`]);
    }
  }
  if (isIpv6) {
    leaks.add("identity",
      "Your IPv6 internet address: a copy of this event goes to a separate TikTok server set up for IPv6, so TikTok sees that address",
      "detected", propertyKeys); // carries a copy of the original event's properties
  }

  return leaks.finish();
}
