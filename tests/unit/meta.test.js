import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeMeta } from "../../src/analysis/decoders/meta.js";

// Real requests captured on gap.com (IDs replaced with fakes).
const gap = JSON.parse(fs.readFileSync(new URL("../fixtures/meta-gap.json", import.meta.url)));
const gapEvent = ev => gap.find(r => r.body.value.some(([k, [v]]) => k === "ev" && v === ev));

// Synthetic GET request in Meta's documented format.
function pixelGet(params) {
  const url = new URL("https://www.facebook.com/tr/");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return { company: "Meta", method: "GET", url: url.href, params: [...url.searchParams], body: null, cookies: [] };
}

const texts = (leaks, kind) => leaks.filter(l => l.kind === kind).map(l => l.text);

test("gap.com ViewContent: product, price, page, previous page, IDs", () => {
  const leaks = decodeMeta(gapEvent("ViewContent"));
  assert.deepEqual(texts(leaks, "did"), ["You viewed “CashSoft Oversized Rollneck Sweater” ($89.95)"]);
  assert.match(texts(leaks, "looking")[0], /^Which page you're on: www\.gap\.com\/browse\/product\.do$/);
  assert.match(texts(leaks, "looking")[1], /^The page you came from: www\.gap\.com/);
  assert.deepEqual(texts(leaks, "identity"), [
    "Meta's ID for your browser, saved in a cookie on this site so it recognizes you next time",
    "Your customer ID from this store, scrambled (hashed). Meta can still match it to your account.",
  ]);
  const did = leaks.find(l => l.kind === "did");
  assert.equal(did.certainty, "decoded");
  assert.ok(did.fields.some(([k]) => k === "cd[content_name]"), "raw fields kept for the technical view");
});

test("gap.com PageView: no action, but the page title", () => {
  const leaks = decodeMeta(gapEvent("PageView"));
  assert.deepEqual(texts(leaks, "did"), []);
  assert.equal(texts(leaks, "looking")[0], "Which page you're on: “CashSoft Oversized Rollneck Sweater | Gap”");
});

test("gap.com automatic button-click event", () => {
  const leaks = decodeMeta(gapEvent("SubscribedButtonClick"));
  assert.deepEqual(texts(leaks, "did"), ["You clicked the “The Gap Gift Shop” button"]);
});

test("messy button text (seen on gap.com) is cleaned up", () => {
  const leaks = decodeMeta(pixelGet({ ev: "SubscribedButtonClick", "cd[buttonText]": "CashSoft Crew Sweater\n$0$0\n0% off: really big deal, extra long text here" }));
  assert.deepEqual(texts(leaks, "did"), ["You clicked the “CashSoft Crew Sweater $0$0 0% off: really big deal, extra l…” button"]);
});

test("unexplained fields are counted, not hidden", () => {
  const other = decodeMeta(gapEvent("ViewContent")).find(l => l.kind === "other");
  assert.equal(other.certainty, "unrecognized");
  assert.deepEqual(other.fields.map(([k]) => k).sort(), ["sh", "sw", "tz"]);
});

test("AddToCart and Purchase (documented format)", () => {
  const cart = decodeMeta(pixelGet({ id: "1", ev: "AddToCart", "cd[content_name]": "Pink Tee", "cd[value]": "24", "cd[currency]": "USD" }));
  assert.deepEqual(texts(cart, "did"), ["You added “Pink Tee” ($24.00) to your cart"]);

  const buy = decodeMeta(pixelGet({ id: "1", ev: "Purchase", "cd[content_ids]": "[\"SKU-1\"]", "cd[value]": "50", "cd[currency]": "EUR" }));
  assert.deepEqual(texts(buy, "did"), ["You bought product #SKU-1 (€50.00)"]);
});

test("Search and custom events", () => {
  assert.deepEqual(texts(decodeMeta(pixelGet({ ev: "Search", "cd[search_string]": "pink tee" })), "did"),
    ["You searched for “pink tee”"]);
  const custom = decodeMeta(pixelGet({ ev: "SizeChartOpened" })).find(l => l.kind === "did");
  assert.equal(custom.text, "You did “SizeChartOpened”");
  assert.equal(custom.certainty, "detected");
});

test("hashed vs. plain personal data", () => {
  const leaks = decodeMeta(pixelGet({ ev: "Lead", "ud[em]": "b".repeat(64), "ud[ph]": "5551234567" }));
  assert.deepEqual(texts(leaks, "identity"), [
    "Your email address, scrambled (hashed). Meta can still match it to your account.",
    "Your phone number, unscrambled",
  ]);
});

test("ignores Meta requests that aren't the pixel endpoint", () => {
  assert.deepEqual(decodeMeta({ company: "Meta", url: "https://connect.facebook.net/en_US/fbevents.js", params: [], body: null }), []);
  assert.deepEqual(decodeMeta({ company: "Meta", url: "https://www.facebook.com/trash", params: [], body: null }), []);
});
