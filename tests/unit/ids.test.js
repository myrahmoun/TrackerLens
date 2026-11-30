import { test } from "node:test";
import assert from "node:assert/strict";
import { findLinks } from "../../src/decoders/ids.js";

const HASH = "ae4724d272b388e434dc8f21d31999916eb3d8f0bfc68c13c9ccedab9fe2c8ce";

function req(company, host, page, params, extra = {}) {
  return { company, trackerHost: host, topUrl: `https://shop.example/${page}`, url: `https://${host}/collect`,
    params: Object.entries(params), body: null, ...extra };
}
const ids = result => result.ids.map(l => `${l.label} → ${l.companies.join(", ")}`);

test("same ID to two companies on several pages: an ID for you", () => {
  const links = findLinks([
    req("Meta", "www.facebook.com", "a", { "ud[external_id]": HASH }),
    req("TikTok", "analytics.tiktok.com", "b", { external_id: HASH }),
  ], { site: "shop.example" });
  assert.deepEqual(ids(links), ["Your customer ID from shop.example (scrambled) → Meta, TikTok"]);
  assert.deepEqual(links.ids[0].fields.map(([k]) => k), ["Meta: ud[external_id]", "TikTok: external_id"]);
  assert.equal(links.events, null);
});

test("IDs on a single page only: matching event codes, counted", () => {
  const links = findLinks([
    req("Meta", "www.facebook.com", "a", { eid: "291338efdcb9503df1107d43b38d73a0" }),
    req("TikTok", "analytics.tiktok.com", "a", { event_id: "291338efdcb9503df1107d43b38d73a0" }),
    req("Meta", "www.facebook.com", "a", { eid: "0b56a2aceecb3eb5e1e8ffd7e6cca5b5" }),
    req("TikTok", "analytics.tiktok.com", "a", { event_id: "0b56a2aceecb3eb5e1e8ffd7e6cca5b5" }),
  ]);
  assert.deepEqual(links.ids, []);
  assert.equal(links.events.count, 2);
  assert.deepEqual(links.events.companies, ["Meta", "TikTok"]);
});

test("names the site's cookie an ID came from", () => {
  const links = findLinks([
    req("Meta", "www.facebook.com", "a", { fbp: "fb.1.1796060785510.119926693680357572" }),
    req("Other", "capi.example-gateway.com", "a", { fbp: "fb.1.1796060785510.119926693680357572" }),
  ], { site: "shop.example", siteCookies: [{ name: "_fbp", value: "fb.1.1796060785510.119926693680357572" }] });
  assert.deepEqual(ids(links), ["Meta's ID for your browser (cookie “_fbp”) → Meta, example-gateway.com"],
    "one line, not one per piece of the value");
});

test("an undecoded tracker reading the site's cookie", () => {
  const links = findLinks([req("Known tracker", "px.criteo.com", "a", { vid: "01a22d90914300a80989199b1a980505400f900f009dc" })],
    { site: "shop.example", siteCookies: [{ name: "utag_main", value: "v_id:01a22d90914300a80989199b1a980505400f900f009dc$_sn:1" }] });
  assert.deepEqual(ids(links), ["An ID for you (cookie “utag_main”) → criteo.com"]);
});

test("not IDs for you: page addresses, account IDs, timestamps, dates, page elements", () => {
  const links = findLinks([
    req("Meta", "www.facebook.com", "p?rid=8aa0063de0d64001a80a7629e20e0333", {
      dl: "https://shop.example/p?rid=8aa0063de0d64001a80a7629e20e0333", rid: "8aa0063de0d64001a80a7629e20e0333",
      tag: "AW-1069567947", ts: "1796060785514", when: "2026-11-30T17:47:17.243Z", "cd[buttonFeatures]": "_R_j9iu8t9ilelubsnqbtbH1_",
    }),
    req("TikTok", "analytics.tiktok.com", "q", {
      url: "https://shop.example/p?rid=8aa0063de0d64001a80a7629e20e0333",
      tag: "AW-1069567947", ts: "1796060785514", when: "2026-11-30T17:47:17.243Z", "trigger_element.attributes.id": "_R_j9iu8t9ilelubsnqbtbH1_",
    }),
  ]);
  assert.deepEqual(links, { ids: [], events: null });
});

test("domains of one owner count as one company", () => {
  const links = findLinks([
    req("Known tracker", "t.co", "a", { twpid: "tw.1796060784918.914917466779847125" }),
    req("Known tracker", "analytics.twitter.com", "b", { twpid: "tw.1796060784918.914917466779847125" }),
  ]);
  assert.deepEqual(links, { ids: [], events: null });
});
