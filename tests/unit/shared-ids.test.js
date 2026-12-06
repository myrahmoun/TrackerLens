import { test } from "node:test";
import assert from "node:assert/strict";
import { findSharedIds } from "../../src/analysis/shared-ids.js";

const HASH = "ae4724d272b388e434dc8f21d31999916eb3d8f0bfc68c13c9ccedab9fe2c8ce";

function req(company, host, page, params, extra = {}) {
  return { company, trackerHost: host, topUrl: `https://shop.example/${page}`, url: `https://${host}/collect`,
    params: Object.entries(params), body: null, ...extra };
}
const ids = result => result.ids.map(l => `${l.label} → ${l.companies.join(", ")}`);

test("same ID to two companies on several pages: an ID for you", () => {
  const shared = findSharedIds([
    req("Meta", "www.facebook.com", "a", { "ud[external_id]": HASH }),
    req("TikTok", "analytics.tiktok.com", "b", { external_id: HASH }),
  ], { site: "shop.example" });
  assert.deepEqual(ids(shared), ["Your customer ID from shop.example (scrambled) → Meta, TikTok"]);
  assert.deepEqual(shared.ids[0].fields.map(([k]) => k), ["Meta: ud[external_id]", "TikTok: external_id"]);
  assert.equal(shared.events, null);
});

test("IDs on a single page only: matching event codes, counted", () => {
  const shared = findSharedIds([
    req("Meta", "www.facebook.com", "a", { eid: "291338efdcb9503df1107d43b38d73a0" }),
    req("TikTok", "analytics.tiktok.com", "a", { event_id: "291338efdcb9503df1107d43b38d73a0" }),
    req("Meta", "www.facebook.com", "a", { eid: "0b56a2aceecb3eb5e1e8ffd7e6cca5b5" }),
    req("TikTok", "analytics.tiktok.com", "a", { event_id: "0b56a2aceecb3eb5e1e8ffd7e6cca5b5" }),
  ]);
  assert.deepEqual(shared.ids, []);
  assert.equal(shared.events.count, 2);
  assert.deepEqual(shared.events.companies, ["Meta", "TikTok"]);
});

test("names the site's cookie an ID came from", () => {
  const shared = findSharedIds([
    req("Meta", "www.facebook.com", "a", { fbp: "fb.1.1796060785510.119926693680357572" }),
    req("Other", "capi.example-gateway.com", "a", { fbp: "fb.1.1796060785510.119926693680357572" }),
  ], { site: "shop.example", siteCookies: [{ name: "_fbp", value: "fb.1.1796060785510.119926693680357572" }] });
  assert.deepEqual(ids(shared), ["Meta's ID for your browser (cookie “_fbp”) → Meta, example-gateway.com"],
    "one line, not one per piece of the value");
});

test("an undecoded tracker reading the site's cookie", () => {
  const shared = findSharedIds([req("Known tracker", "px.criteo.com", "a", { vid: "01a22d90914300a80989199b1a980505400f900f009dc" })],
    { site: "shop.example", siteCookies: [{ name: "utag_main", value: "v_id:01a22d90914300a80989199b1a980505400f900f009dc$_sn:1" }] });
  assert.deepEqual(ids(shared), ["An ID for you (cookie “utag_main”) → criteo.com"]);
});

test("not IDs for you: page addresses, account IDs, timestamps, dates, page elements", () => {
  const shared = findSharedIds([
    req("Meta", "www.facebook.com", "p?rid=8aa0063de0d64001a80a7629e20e0333", {
      dl: "https://shop.example/p?rid=8aa0063de0d64001a80a7629e20e0333", rid: "8aa0063de0d64001a80a7629e20e0333",
      tag: "AW-1069567947", ts: "1796060785514", when: "2026-11-30T17:47:17.243Z", "cd[buttonFeatures]": "_R_j9iu8t9ilelubsnqbtbH1_",
    }),
    req("TikTok", "analytics.tiktok.com", "q", {
      url: "https://shop.example/p?rid=8aa0063de0d64001a80a7629e20e0333",
      tag: "AW-1069567947", ts: "1796060785514", when: "2026-11-30T17:47:17.243Z", "trigger_element.attributes.id": "_R_j9iu8t9ilelubsnqbtbH1_",
    }),
  ]);
  assert.deepEqual(shared, { ids: [], events: null });
});

test("domains of one owner count as one company", () => {
  const shared = findSharedIds([
    req("Known tracker", "t.co", "a", { twpid: "tw.1796060784918.914917466779847125" }),
    req("Known tracker", "analytics.twitter.com", "b", { twpid: "tw.1796060784918.914917466779847125" }),
  ]);
  assert.deepEqual(shared, { ids: [], events: null });
});

test("product codes are not IDs for you, even when the page address has them in another case", () => {
  const code = "24NIKMDNKLWRTRVRKMNS";
  const shared = findSharedIds([
    req("Meta", "www.facebook.com", "p/24nikmdnklwrtrvrkmns", { "cd[content_ids]": code }),
    req("Known tracker", "api.truefitcorp.com", "a", { productId: code }),
    req("Known tracker", "collect.adobedc.net", "b", { ref: code }),
  ]);
  assert.deepEqual(shared, { ids: [], events: null });
});

test("one company on two domains with the same name counts once", () => {
  const shared = findSharedIds([
    req("Known tracker", "sync.tpmn.co.kr", "a", { tpmn_nid: "26a681017b4fdc02f3aef3aa921ede3e" }),
    req("Known tracker", "sync.tpmn.io", "b", { tpmn_nid: "26a681017b4fdc02f3aef3aa921ede3e" }),
  ]);
  assert.deepEqual(shared, { ids: [], events: null });
});

test("names Adobe's and AppNexus' IDs", () => {
  const { ids: found } = findSharedIds([
    req("Known tracker", "edge.adobedc.net", "a", { ECID: "20982438638298238101824957057881185882" }),
    req("Known tracker", "beacon.riskified.com", "b", { sid: "20982438638298238101824957057881185882" }),
    req("Known tracker", "gum.criteo.com", "a", { appnxsid: "2419072137927543832" }),
    req("Known tracker", "mediawallahscript.com", "b", { uid: "2419072137927543832" }),
  ]);
  assert.deepEqual(found.map(l => l.label).sort(), [
    "Adobe's ID for your browser", "AppNexus (Xandr)'s ID for your browser, used in ad auctions"]);
});
