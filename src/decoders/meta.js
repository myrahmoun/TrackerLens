// Meta Pixel decoder: turns a facebook.com/tr request into plain-language leaks.
//
// A leak is { company, kind, text, certainty, fields }:
//   kind:      "did" (an action) | "looking" (which page) | "identity" (who you are) | "other"
//   text:      plain-language sentence for general users
//   certainty: "decoded" (we know what it means) | "detected" (an ID, meaning partly inferred)
//              | "unrecognized" (fields we can't interpret)
//   fields:    the raw [key, value] pairs behind it, for the technical view

import { SHA256, cleanText, describeProduct, leakCollector, money, readData, shortUrl } from "./common.js";

// Standard events. `p` = product description, `d` = request data.
const EVENTS = {
  ViewContent: (p) => `You viewed ${p}`,
  AddToCart: (p) => `You added ${p} to your cart`,
  AddToWishlist: (p) => `You saved ${p} to your wishlist`,
  InitiateCheckout: (p) => `You started checking out${p ? ` (${p})` : ""}`,
  AddPaymentInfo: () => "You entered payment details",
  Purchase: (p) => `You bought ${p}`,
  Search: (p, d) => `You searched for “${cleanText(d.get("cd[search_string]")) || "something"}”`,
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
  try {
    const u = new URL(record.url);
    return /(^|\.)facebook\.com$/.test(u.hostname) && /^\/tr\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

// cd[content_name] is often a JSON array string: '["Pink Tee"]'.
function listValue(raw) {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
  } catch {
    return [raw];
  }
}

export function decodeMeta(record) {
  if (!isMetaPixel(record)) {
    return [];
  }
  const data = readData(record);
  const leaks = leakCollector("Meta", data, TECHNICAL);

  // What you did
  const ev = data.get("ev");
  if (ev && ev !== "PageView") {
    const describe = EVENTS[ev];
    const p = describeProduct({
      names: listValue(data.get("cd[content_name]")),
      ids: listValue(data.get("cd[content_ids]")),
      price: money(data.get("cd[value]"), data.get("cd[currency]") || "USD"),
    });
    leaks.add("did",
      describe ? describe(p || "a product", data) : `You did “${ev}”${p ? `: ${p}` : ""}`,
      describe ? "decoded" : "detected",
      ["ev", ...[...data.keys()].filter(k => k.startsWith("cd["))]);
  }

  // What you're looking at
  if (data.has("dl")) {
    const title = data.get("pmd[title]");
    leaks.add("looking", `Which page you're on: ${title ? `“${title}”` : shortUrl(data.get("dl"))}`,
      "decoded", ["dl", "pmd[title]", "pmd[description]"]);
  }
  if (data.has("rl")) {
    leaks.add("looking", `The page you came from: ${shortUrl(data.get("rl"))}`, "decoded", ["rl"]);
  }

  // Who you are
  if (data.has("fbp")) {
    leaks.add("identity", "Meta's ID for your browser, saved in a cookie on this site so it recognizes you next time",
      "detected", ["fbp"]);
  }
  if (data.has("fbc")) {
    leaks.add("identity", "That you arrived by clicking a Meta ad (an ID for that click)", "detected", ["fbc"]);
  }
  for (const [code, label] of Object.entries(PERSONAL)) {
    const key = `ud[${code}]`;
    if (data.has(key)) {
      leaks.add("identity", SHA256.test(data.get(key)) ?
        `Your ${label}, scrambled (hashed). Meta can still match it to your account.` :
        `Your ${label}, unscrambled`, "decoded", [key]);
    }
  }

  // Newer pixels repeat custom data without the cd[…] wrapper (content_name next to cd[content_name]).
  for (const k of data.keys()) {
    const base = k.replace(/\[.*$/, "");
    if (data.has(`cd[${base}]`)) {
      leaks.skip(k);
    }
  }

  return leaks.finish();
}
