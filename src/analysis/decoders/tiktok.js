// TikTok Pixel decoder: JSON bodies sent to analytics.tiktok.com/api/v2/pixel*.
// JSON is flattened to dotted keys ("properties.content_name") so the raw fields read the same
// as other trackers'.

import { leakCollector } from "../leaks.js";
import { flatten, parseJson, parseUrl } from "../request.js";
import {
  adClickText, browserIdText, cleanText, describeEvent, describeProduct, money, describePage, personalText,
  referrerText, searchText,
} from "../wording.js";

const COMPANY = "TikTok";

const EVENTS = {
  ViewContent: p => `You viewed ${p}`,
  AddToCart: p => `You added ${p} to your cart`,
  AddToWishlist: p => `You saved ${p} to your wishlist`,
  InitiateCheckout: () => "You started checking out",
  AddPaymentInfo: () => "You entered payment details",
  PlaceAnOrder: p => `You placed an order for ${p}`,
  CompletePayment: p => `You bought ${p}`,
  Purchase: p => `You bought ${p}`,
  Search: (p, d) => searchText(d.get("properties.query")),
  SubmitForm: () => "You submitted a form",
  CompleteRegistration: () => "You created an account",
  Subscribe: () => "You subscribed",
  Contact: () => "You contacted the business",
  ClickButton: () => "You clicked a button",
  EngagedSession: () => "That you were actively browsing (TikTok calls this an “engaged session”)",
};
const SILENT_EVENTS = /^(Pageview|PageView|LandingPageView|EnrichIpv6|EnrichAM)$/; // Enrich*: identity top-ups

const PERSONAL = { external_id: "customer ID from this store", email: "email address", phone_number: "phone number" };

// Only `properties.*` (what the store chose to send) can be "unexplained"; the rest is pixel plumbing.
const TECHNICAL = /^(?!properties\.)/;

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
  const product = (Array.isArray(list) ? list : [list]).find(x => x?.["@type"] === "Product");
  if (!product) {
    return null;
  }
  const offer = [].concat(product.offers || [])[0] || {};
  return describeProduct({
    names: product.name ? [product.name] : [],
    price: money(offer.price ?? offer.lowPrice, offer.priceCurrency || "USD"),
  });
}

export function decodeTikTok(record) {
  const u = parseUrl(record.url);
  const isPixel = /^\/api\/v2\/pixel(\/|$)/.test(u?.pathname);
  const isIpv6 = u?.pathname === "/ipv6/enrich_ipv6";
  const body = record.body?.kind === "text" && parseJson(record.body.value);
  if (!(isPixel || isIpv6) || !body) {
    return []; // scripts and diagnostics
  }
  const data = flatten(body);
  const leaks = leakCollector(COMPANY, data, TECHNICAL);
  const keys = [...data.keys()];
  const propertyKeys = keys.filter(k => k.startsWith("properties."));

  // What you did
  const ev = data.get("event");
  if (ev && !SILENT_EVENTS.test(ev)) {
    const { text, certainty, ...about } = describeEvent(EVENTS, ev, productFromProperties(data), data);
    leaks.add("did", text, certainty, ["event", ...propertyKeys], about);
  }
  const action = data.get("action");
  if (action === "Click") {
    const text = cleanText(data.get("auto_collected_properties.trigger_element.inner_text"));
    leaks.add("did", text ? `You clicked “${text}”` : "You clicked something on the page", "decoded",
      ["action", ...keys.filter(k => k.startsWith("auto_collected_properties."))]);
  }

  // What you're looking at
  if (data.has("context.page.url")) {
    const page = describePage(data.get("context.page.url"));
    leaks.add("looking", page.text, "decoded", ["context.page.url"], page);
  }
  if (data.has("context.page.referrer")) {
    leaks.add("looking", referrerText(data.get("context.page.referrer")), "decoded", ["context.page.referrer"]);
  }
  if (action === "Metadata") {
    const product = productFromJsonLd(data.get("auto_collected_properties.content_data.json_ld"));
    if (product?.text) {
      leaks.add("looking", `The product on this page: ${product.text} (copied from the page automatically)`, "decoded",
        ["auto_collected_properties.content_data.json_ld"]);
    }
  }

  // Who you are
  if (data.has("context.user.anonymous_id")) {
    leaks.add("identity", browserIdText(COMPANY), "detected", ["context.user.anonymous_id"]);
  }
  if (data.has("context.ad.callback")) {
    leaks.add("identity", adClickText(COMPANY), "detected", ["context.ad.callback"]);
  }
  for (const [field, label] of Object.entries(PERSONAL)) {
    const key = `context.user.${field}`;
    if (data.has(key)) {
      leaks.add("identity", personalText(label, data.get(key), COMPANY), "decoded", [key]);
    }
  }
  for (const [kind, label] of [["email", "email address"], ["phone", "phone number"]]) {
    const key = `signal_diagnostic_labels.raw_auto_${kind}.label`;
    if (data.has(key) && data.get(key) !== "missing") {
      leaks.add("identity", `TikTok's pixel searched this page for your ${label} and found one`, "detected", [key]);
    }
  }
  if (isIpv6) {
    leaks.add("identity",
      "Your IPv6 internet address: a copy of this event goes to a separate TikTok server set up for IPv6, so TikTok sees that address",
      "detected", propertyKeys); // carries a copy of the original event's properties
  }

  return leaks.finish();
}
