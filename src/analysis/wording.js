// Plain-language wording shared by the decoders. Shared sentences must match exactly so that
// the same fact from different requests (or decoders) merges into one line in the popup.

import { isHashed } from "./request.js";

// Collapse whitespace and cap length (scraped text can contain line breaks and leftovers).
export function cleanText(text, max = 60) {
  const t = (text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// plural(1, "thing") -> "1 thing"; plural(2, "company") -> "2 companies"
export function plural(n, word) {
  return n === 1 ? `${n} ${word}` : `${n} ${word.endsWith("y") ? `${word.slice(0, -1)}ie` : word}s`;
}

function shortUrl(url) {
  try {
    const u = new URL(url);
    return u.hostname + u.pathname;
  } catch {
    return url;
  }
}

export function money(value, currency = "USD") {
  const n = Number(value);
  if (value === undefined || value === null || value === "" || Number.isNaN(n)) {
    return "";
  }
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  } catch {
    return String(n);
  }
}

// How much a line says, for leaks with a `topic` (see leaks.js). The summary keeps only the most
// detailed line per topic.
export const DETAIL = { vague: 1, numbered: 2, named: 3 };

// { text, detail }: "“Pink Tee” (Pink / M) ($24.00)" (named), "product #123" (numbered),
// "an item ($24.00)" (vague), or text "" and detail 0 if nothing is known.
// `variants` line up with `names` (size, color…). A zero price says nothing and is left out.
export function describeProduct({ names = [], ids = [], variants = [], price = "" }) {
  const cost = /^\D*0(\.0+)?$/.test(price) ? "" : price;
  const withCost = what => [what, cost && `(${cost})`].filter(Boolean).join(" ");
  if (names.length) {
    const named = names.map((n, i) => `“${cleanText(n)}”${variants[i] ? ` (${cleanText(variants[i], 40)})` : ""}`);
    return { text: withCost(named.join(", ")), detail: DETAIL.named };
  }
  if (ids.length) {
    return { text: withCost(`product #${ids.join(", #")}`), detail: DETAIL.numbered };
  }
  return cost ? { text: `an item (${cost})`, detail: DETAIL.vague } : { text: "", detail: 0 };
}

// A tracker's event as a leak's { text, certainty, topic?, detail? }. `events` maps event names to
// (productText, data) => text. Unknown events are still reported, by name, as "detected".
// When the sentence names the product, the event is its topic, so the vaguer versions of it
// (an item < product # < named) can be dropped.
export function describeEvent(events, name, product, data, { shownName = name, topic = name } = {}) {
  const describe = events[name];
  const shown = product.text || "a product";
  const text = describe ? describe(shown, data) : `You did “${shownName}”${product.text ? `: ${shown}` : ""}`;
  const certainty = describe ? "decoded" : "detected";
  return text.includes(shown) ? { text, certainty, topic, detail: product.detail || DETAIL.vague } : { text, certainty };
}

// { text, topic, detail }: "Which page you're on: “Title”" (named), or the address (vague).
export function describePage(url, title) {
  return title?.trim() ?
    { text: `Which page you're on: “${cleanText(title, 80)}”`, topic: "page", detail: DETAIL.named } :
    { text: `Which page you're on: ${shortUrl(url)}`, topic: "page", detail: DETAIL.vague };
}

export const referrerText = url => `The page you came from: ${shortUrl(url)}`;

export const searchText = query => `You searched for “${cleanText(query) || "something"}”`;

export const browserIdText = company =>
  `${company}'s ID for your browser, saved in a cookie on this site so it recognizes you next time`;

export const adClickText = company => `That you arrived by clicking a ${company} ad (an ID for that click)`;

// Personal data such as an email address, sent as is or scrambled (hashed) for matching to accounts.
export function personalText(label, value, company) {
  return isHashed(value) ?
    `Your ${label}, scrambled (hashed). ${company ? `${company} can still match it to your account.` :
      "Companies can still match it to your accounts."}` :
    `Your ${label}, unscrambled`;
}

export const otherDetailsText = n => `${plural(n, "other detail")} we can't interpret yet`;
