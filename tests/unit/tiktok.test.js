import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeTikTok } from "../../src/analysis/decoders/tiktok.js";

// Real requests captured on gap.com (IDs replaced with FAKE_*).
const gap = JSON.parse(fs.readFileSync(new URL("../fixtures/tiktok-gap.json", import.meta.url)));

// Synthetic pixel request in TikTok's documented format.
function pixel(body) {
  return {
    company: "TikTok", method: "POST", url: "https://analytics.tiktok.com/api/v2/pixel",
    params: [], cookies: [], body: { kind: "text", value: JSON.stringify(body) },
  };
}

const texts = (leaks, kind) => leaks.filter(l => l.kind === kind).map(l => l.text);

test("gap.com ViewContent: product, page, IDs", () => {
  const leaks = decodeTikTok(gap.view_content);
  assert.deepEqual(texts(leaks, "did"), ["You viewed “CashSoft Oversized Rollneck Sweater” ($89.95)"]);
  assert.equal(texts(leaks, "looking")[0], "Which page you're on: www.gap.com/browse/product.do");
  assert.deepEqual(texts(leaks, "identity"), [
    "TikTok's ID for your browser, saved in a cookie on this site so it recognizes you next time",
    "Your customer ID from this store, scrambled (hashed). TikTok can still match it to your account.",
  ]);
  assert.equal(leaks.find(l => l.kind === "other"), undefined, "all store-sent properties explained");
});

test("gap.com page view is not an action; engaged session is", () => {
  assert.deepEqual(texts(decodeTikTok(gap.pageview), "did"), []);
  assert.deepEqual(texts(decodeTikTok(gap.engaged_session), "did"),
    ["That you were actively browsing (TikTok calls this an “engaged session”)"]);
});

test("gap.com automatic click tracking: “Add to Bag”", () => {
  const did = decodeTikTok(gap.click_add_to_bag).find(l => l.kind === "did");
  assert.equal(did.text, "You clicked “Add to Bag”");
  assert.ok(did.fields.some(([k]) => k === "auto_collected_properties.trigger_element.xpath"),
    "technical view shows exactly which element was recorded");
});

test("gap.com page metadata: product copied from the page", () => {
  assert.ok(texts(decodeTikTok(gap.metadata), "looking").some(t =>
    /^The product on this page: “.+” \(\$[\d.]+\) \(copied from the page automatically\)$/.test(t)));
});

test("gap.com IPv6 request", () => {
  const identity = texts(decodeTikTok(gap.enrich_ipv6), "identity");
  assert.ok(identity.some(t => t.startsWith("Your IPv6 internet address")));
  assert.equal(decodeTikTok(gap.enrich_ipv6).find(l => l.kind === "other"), undefined);
});

test("loading TikTok's script sends nothing about you", () => {
  assert.deepEqual(decodeTikTok(gap.script), []);
});

test("purchase, search, ad click, hashed email (documented format)", () => {
  const buy = decodeTikTok(pixel({
    event: "CompletePayment",
    properties: { value: 24, currency: "USD", contents: [{ content_id: "SKU1", content_name: "Pink Tee", quantity: 1 }] },
    context: { ad: { callback: "E.C.P.xyz" }, user: { email: "d".repeat(64) } },
  }));
  assert.deepEqual(texts(buy, "did"), ["You bought “Pink Tee” ($24.00)"]);
  assert.deepEqual(texts(buy, "identity"), [
    "That you arrived by clicking a TikTok ad (an ID for that click)",
    "Your email address, scrambled (hashed). TikTok can still match it to your account.",
  ]);
  assert.deepEqual(texts(decodeTikTok(pixel({ event: "Search", properties: { query: "pink tee" } })), "did"),
    ["You searched for “pink tee”"]);
});

test("auto-detected email on the page; unknown properties are counted", () => {
  const leaks = decodeTikTok(pixel({
    event: "Pageview", properties: { loyalty_tier: "gold" },
    signal_diagnostic_labels: { raw_auto_email: { label: "valid" }, raw_auto_phone: { label: "missing" } },
  }));
  assert.deepEqual(texts(leaks, "identity"), ["TikTok's pixel searched this page for your email address and found one"]);
  assert.deepEqual(leaks.find(l => l.kind === "other").fields, [["properties.loyalty_tier", "gold"]]);
});

test("ignores malformed bodies", () => {
  assert.deepEqual(decodeTikTok({ ...pixel({}), body: { kind: "text", value: "not json" } }), []);
});
