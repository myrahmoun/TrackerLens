import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeGoogle } from "../../src/analysis/decoders/google.js";

// Real requests captured on gap.com (IDs replaced with FAKE_*).
const gap = JSON.parse(fs.readFileSync(new URL("../fixtures/google-gap.json", import.meta.url)));

function tag(url) {
  const u = new URL(url);
  return { company: "Google", method: "GET", url: u.href, params: [...u.searchParams], body: null, cookies: [] };
}

const texts = (leaks, kind) => leaks.filter(l => l.kind === kind).map(l => l.text);

test("gap.com Ads tag: viewed product, page title, previous page, IDs", () => {
  const leaks = decodeGoogle(gap.ads_view_item);
  assert.deepEqual(texts(leaks, "did"), ["You viewed product #820732"]);
  assert.match(texts(leaks, "looking")[0], /^Which page you're on: “.+ \| Gap”$/);
  assert.match(texts(leaks, "looking")[1], /^The page you came from: /);
  assert.ok(texts(leaks, "identity").includes(
    "Google's ID for your browser, saved in a cookie on this site so it recognizes you next time"));
});

test("gap.com page view: product decoded from `sdl`, Google ad click", () => {
  const leaks = decodeGoogle(gap.ccm_page_view_sdl);
  assert.deepEqual(texts(leaks, "did"), [], "page_view is not an action");
  assert.ok(texts(leaks, "looking").includes("The product on this page: “100% Cotton Oversized Sweater” ($31.00)"));
  assert.ok(texts(leaks, "looking").includes("The page you came from: www.google.com/"));
  assert.ok(texts(leaks, "identity").includes("That you arrived by clicking a Google ad (an ID for that click)"));
});

test("gap.com GA-style view_item: new-customer flag", () => {
  const leaks = decodeGoogle(gap.ccm_view_item_new_customer);
  assert.ok(texts(leaks, "identity").includes("Whether you're a new customer of this store (it said: no)"));
});

test("gap.com Floodlight: data packed in the URL path", () => {
  const leaks = decodeGoogle(gap.floodlight);
  const looking = texts(leaks, "looking");
  assert.ok(looking.some(t => t.startsWith("Which page you're on: www.gap.com/browse/")));
  assert.ok(looking.some(t => /^Details this store chose to send: “gap:browse:.*product:/.test(t)));
  assert.ok(texts(leaks, "identity").includes("That you arrived by clicking a Google ad (an ID for that click)"));
});

test("gap.com cookie syncing with Tealium", () => {
  assert.deepEqual(texts(decodeGoogle(gap.cookie_sync), "identity"), [
    "Google and “tealium_dmp” swapped their IDs for you (“cookie syncing”), so they can combine what each knows about you",
  ]);
});

test("loading Google's script sends nothing about you", () => {
  assert.deepEqual(decodeGoogle(gap.script), []);
});

test("plumbing fields are ignored; screen size is counted as unexplained", () => {
  const other = decodeGoogle(gap.ads_view_item).find(l => l.kind === "other");
  const keys = other.fields.map(([k]) => k);
  assert.ok(keys.includes("u_w") && keys.includes("u_h"));
  assert.ok(!keys.includes("gtm") && !keys.includes("random"));
});

test("Google Analytics 4: add_to_cart with item, analytics IDs (documented format)", () => {
  const leaks = decodeGoogle(tag("https://region1.google-analytics.com/g/collect?v=2&tid=G-X&cid=123.456&uid=user42&en=add_to_cart&cu=USD&pr1=idSKU1~nmPink%20Tee~pr24.00~qt1&dl=https%3A%2F%2Fshop.example%2Ftee&dt=Pink%20Tee"));
  assert.deepEqual(texts(leaks, "did"), ["You added “Pink Tee” ($24.00) to your cart"]);
  assert.deepEqual(texts(leaks, "identity"), [
    "Google Analytics' ID for your browser, saved in a cookie on this site",
    "This store's own ID for you",
  ]);
});

test("search and purchase (documented format)", () => {
  assert.deepEqual(texts(decodeGoogle(tag("https://www.google-analytics.com/g/collect?en=search&ep.search_term=pink%20tee")), "did"),
    ["You searched for “pink tee”"]);
  assert.deepEqual(texts(decodeGoogle(tag("https://www.google-analytics.com/g/collect?en=purchase&epn.value=50&cu=EUR")), "did"),
    ["You bought an item (€50.00)"]);
});

test("enhanced conversions: hashed email; marker-only `em` is not a leak", () => {
  const hashed = decodeGoogle(tag(`https://www.google.com/pagead/1p-conversion/1/?en=purchase&em=tv.1~em.${"c".repeat(64)}`));
  assert.ok(texts(hashed, "identity").includes("Your email address, scrambled (hashed). Google can still match it to your account."));
  const marker = decodeGoogle(tag("https://www.google.com/pagead/1p-conversion/1/?en=page_view&em=tv.1"));
  assert.deepEqual(texts(marker, "identity"), []);
  assert.equal(marker.find(l => l.kind === "other"), undefined);
});

test("“Sign in with Google” checks whether you're logged in to Google", () => {
  const leaks = decodeGoogle(tag("https://accounts.google.com/gsi/status?client_id=123.apps.googleusercontent.com&as=abc"));
  assert.deepEqual(texts(leaks, "identity"), ["Whether you're signed in to a Google account (checked for “Sign in with Google”)"]);
});
