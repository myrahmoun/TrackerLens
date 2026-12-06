import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeUrls } from "../../src/analysis/decoders/urls.js";

const pinterestGap = JSON.parse(fs.readFileSync(new URL("../fixtures/pinterest-gap.json", import.meta.url)));

const PAGE = "https://shop.example/search?q=pink+tee&utm_source=newsletter&utm_medium=email&gclid=Cj0KCQiA1234567";

function req(company, host, params, topUrl = PAGE) {
  return { company, trackerHost: host, topUrl, url: `https://${host}/collect`, params: Object.entries(params), body: null };
}
const texts = leaks => leaks.map(l => l.text);

test("gap.com: Pinterest received Google's ad-click ID inside the page address", () => {
  assert.ok(texts(decodeUrls(pinterestGap.init))
    .includes("That you came from a Google ad (Google's click ID was in the page address)"));
});

test("search terms, campaign tags, another company's click ID", () => {
  assert.deepEqual(texts(decodeUrls(req("Meta", "www.facebook.com", { dl: PAGE }))), [
    "You searched for “pink tee”",
    "That you came from a Google ad (Google's click ID was in the page address)",
    "What brought you here: newsletter / email",
  ]);
});

test("a company's own click ID is left to its decoder", () => {
  assert.ok(!texts(decodeUrls(req("Google", "www.google.com", { dl: PAGE }))).some(t => t.includes("Google ad")));
});

test("email address in the page address", () => {
  const page = "https://shop.example/welcome?email=me%40example.com";
  assert.deepEqual(texts(decodeUrls(req("TikTok", "analytics.tiktok.com", { url: page }, page))),
    ["Your email address, unscrambled (it was in the page address)"]);
});

test("undecoded trackers: grouped as Other trackers, with who received it; page address reported", () => {
  const leaks = decodeUrls(req("Known tracker", "px.criteo.com", { u: PAGE }));
  assert.ok(leaks.every(l => l.company === "Other trackers"));
  assert.ok(leaks.every(l => l.recipients[0] === "criteo.com"));
  assert.ok(texts(leaks).includes("Which page you're on: shop.example/search"));
});

test("ignores other trackers' URLs, placeholder click IDs, and non-tracker third parties", () => {
  const logged = "https://bat.bing.com/action/0?msclkid=Cj0KCQiA9999999&q=secret";
  assert.deepEqual(decodeUrls(req("Known tracker", "nr-data.net", { resourceUrl: logged }, "https://shop.example/")), []);
  const placeholder = "https://shop.example/p?msclkid=N";
  assert.deepEqual(decodeUrls(req("Meta", "www.facebook.com", { dl: placeholder }, placeholder)), []);
  assert.deepEqual(decodeUrls(req("Other", "fonts.example-cdn.com", { u: PAGE })), []);
});

test("search terms in a referrer from another site count", () => {
  const leaks = decodeUrls(req("Meta", "www.facebook.com", { rl: "https://www.bing.com/search?q=gap+sweater" },
    "https://shop.example/"));
  assert.deepEqual(texts(leaks), ["You searched for “gap sweater”"]);
});
