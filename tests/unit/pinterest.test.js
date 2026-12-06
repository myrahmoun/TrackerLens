import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodePinterest } from "../../src/analysis/decoders/pinterest.js";

// Real requests captured on gap.com (IDs replaced with FAKE_*).
const gap = JSON.parse(fs.readFileSync(new URL("../fixtures/pinterest-gap.json", import.meta.url)));

// Synthetic request in Pinterest's documented format; objects become JSON parameters.
function tag(params) {
  const url = new URL("https://ct.pinterest.com/v3/");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : v);
  }
  return { company: "Pinterest", method: "GET", url: url.href, params: [...url.searchParams], body: null, cookies: [] };
}

const texts = (leaks, kind) => leaks.filter(l => l.kind === kind).map(l => l.text);

test("gap.com page visit with a product: viewed, page title, browser ID", () => {
  const leaks = decodePinterest(gap.pagevisit_product);
  assert.equal(texts(leaks, "did").length, 1);
  assert.match(texts(leaks, "did")[0], /^You viewed “.+”$/);
  assert.equal(texts(leaks, "looking")[0], "Which page you're on: www.gap.com/browse/product.do"); // no title sent here
  assert.deepEqual(texts(leaks, "identity"),
    ["Pinterest's ID for your browser, saved in a cookie on this site so it recognizes you next time"]);
});

test("gap.com init: no action, but page, title and where you came from", () => {
  const leaks = decodePinterest(gap.init);
  assert.deepEqual(texts(leaks, "did"), []);
  assert.equal(texts(leaks, "looking")[0], "Which page you're on: “100% Cotton Oversized Sweater | Gap”");
  assert.equal(texts(leaks, "looking")[1], "The page you came from: www.google.com/");
  assert.deepEqual(leaks.find(l => l.kind === "other").fields.map(([k]) => k).sort(), ["ad.sh", "ad.sw"]);
});

test("gap.com /user/ endpoint decodes the same way", () => {
  assert.match(texts(decodePinterest(gap.user_endpoint), "did")[0], /^You viewed “.+”$/);
});

test("helper frame and script send nothing about you", () => {
  assert.deepEqual(decodePinterest(gap.helper_frame), []);
  assert.deepEqual(decodePinterest(gap.script), []);
});

test("add to cart, checkout, search (documented format)", () => {
  const items = [{ product_id: "SKU1", product_name: "Pink Tee", product_price: 24 }];
  assert.deepEqual(texts(decodePinterest(tag({ event: "addtocart", ed: { currency: "USD", line_items: items } })), "did"),
    ["You added “Pink Tee” ($24.00) to your cart"]);
  assert.deepEqual(texts(decodePinterest(tag({ event: "checkout", ed: { value: 48, currency: "USD", line_items: items } })), "did"),
    ["You bought “Pink Tee” ($48.00)"]);
  assert.deepEqual(texts(decodePinterest(tag({ event: "search", ed: { search_query: "pink tee" } })), "did"),
    ["You searched for “pink tee”"]);
});

test("hashed email, store customer ID, custom events", () => {
  const leaks = decodePinterest(tag({ event: "custom", pd: { em: "f".repeat(64), external_id: ["c123"] } }));
  assert.deepEqual(texts(leaks, "identity"), [
    "Your email address, scrambled (hashed). Pinterest can still match it to your account.",
    "Your customer ID from this store",
  ]);
  const did = leaks.find(l => l.kind === "did");
  assert.equal(did.text, "You did “custom”");
  assert.equal(did.certainty, "detected");
});
