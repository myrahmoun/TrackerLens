// Meta Pixel decoder: facebook.com/tr requests.

import { leakCollector } from "../leaks.js";
import { parseJson, parseUrl, readData } from "../request.js";
import {
  adClickText, browserIdText, cleanText, describeEvent, describeProduct, money, describePage, personalText,
  referrerText, searchText,
} from "../wording.js";

const COMPANY = "Meta";

// Standard events. `p` = product description, `d` = request data.
const EVENTS = {
  ViewContent: p => `You viewed ${p}`,
  AddToCart: p => `You added ${p} to your cart`,
  AddToWishlist: p => `You saved ${p} to your wishlist`,
  InitiateCheckout: p => `You started checking out${p ? ` (${p})` : ""}`,
  AddPaymentInfo: () => "You entered payment details",
  Purchase: p => `You bought ${p}`,
  Search: (p, d) => searchText(d.get("cd[search_string]")),
  Lead: () => "You submitted a form, such as a sign-up",
  CompleteRegistration: () => "You created an account",
  Subscribe: () => "You subscribed",
  Contact: () => "You contacted the business",
  SubscribedButtonClick: (p, d) => {
    const text = cleanText(d.get("cd[buttonText]"));
    return /[a-z]/i.test(text) ? `You clicked the “${text}” button` : "You clicked a button"; // e.g. a cart count "0"
  },
};

// Personal data Meta accepts for matching you to a Meta account ("advanced matching").
const PERSONAL = {
  em: "email address", ph: "phone number", fn: "first name", ln: "last name",
  ge: "gender", db: "date of birth", ct: "city", st: "state", zp: "zip code",
  country: "country", external_id: "customer ID from this store",
};

// Pixel plumbing that says nothing about you.
const TECHNICAL = /^(id|ev|v|r|a|o|ts|it|eid|es|ec|cf|coo|iw|if|ic|imft|iss|tm|rqm|aems|plt|cs_est|est_fired|hmd|pid|pl|ler|ss|ss_rks|pm|hrl|cs_cc|dlc|rlc|pmd\[keywords\]|ups\[.*\]|cd\[(buttonFeatures|formFeatures|pageFeatures)\]|(expv2|ie|mft|ap|aud|cud|ncud|pmd\[contents\])(\[.*)?)$/;

function isMetaPixel(record) {
  const u = parseUrl(record.url);
  return Boolean(u) && /(^|\.)facebook\.com$/.test(u.hostname) && /^\/tr\/?$/.test(u.pathname);
}

// cd[content_name] is often a JSON array string: '["Pink Tee"]'.
function listValue(raw) {
  if (!raw) {
    return [];
  }
  const parsed = parseJson(raw);
  if (parsed === null) {
    return [raw];
  }
  return Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
}

export function decodeMeta(record) {
  if (!isMetaPixel(record)) {
    return [];
  }
  const data = readData(record);
  const leaks = leakCollector(COMPANY, data, TECHNICAL);

  // What you did
  const ev = data.get("ev");
  if (ev && ev !== "PageView") {
    const product = describeProduct({
      names: listValue(data.get("cd[content_name]")),
      ids: listValue(data.get("cd[content_ids]")),
      price: money(data.get("cd[value]"), data.get("cd[currency]") || "USD"),
    });
    const { text, certainty, ...about } = describeEvent(EVENTS, ev, product, data);
    leaks.add("did", text, certainty, ["ev", ...[...data.keys()].filter(k => k.startsWith("cd["))], about);
  }

  // What you're looking at
  if (data.has("dl")) {
    const page = describePage(data.get("dl"), data.get("pmd[title]"));
    leaks.add("looking", page.text, "decoded", ["dl", "pmd[title]", "pmd[description]"], page);
  }
  if (data.has("rl")) {
    leaks.add("looking", referrerText(data.get("rl")), "decoded", ["rl"]);
  }

  // Who you are
  if (data.has("fbp")) {
    leaks.add("identity", browserIdText(COMPANY), "detected", ["fbp"]);
  }
  if (data.has("fbc")) {
    leaks.add("identity", adClickText(COMPANY), "detected", ["fbc"]);
  }
  for (const [code, label] of Object.entries(PERSONAL)) {
    const key = `ud[${code}]`;
    if (data.has(key)) {
      leaks.add("identity", personalText(label, data.get(key), COMPANY), "decoded", [key]);
    }
  }

  // Newer pixels repeat custom data without the cd[…] wrapper (content_name next to cd[content_name]).
  for (const k of data.keys()) {
    if (data.has(`cd[${k.replace(/\[.*$/, "")}]`)) {
      leaks.skip(k);
    }
  }

  return leaks.finish();
}
