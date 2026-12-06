import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeCount, summarize } from "../../src/analysis/summary.js";
import { describeEvent, describePage, describeProduct } from "../../src/analysis/wording.js";

const leak = (company, kind, text, fields = [], about = {}) => ({ company, kind, text, certainty: "decoded", fields, ...about });
// Leaks worded the way the decoders word them, with their topic and detail.
const page = (company, url, title) => {
  const { text, ...about } = describePage(url, title);
  return leak(company, "looking", text, [], about);
};
const EVENTS = { view: p => `You viewed ${p}`, cart: p => `You added ${p} to your cart` };
const event = (company, name, product) => {
  const { text, ...about } = describeEvent(EVENTS, name, describeProduct(product), new Map());
  return leak(company, "did", text, [], about);
};
const req = (time, leaks, extra = {}) =>
  ({ time, leaks, company: leaks[0]?.company || "Other", trackerHost: "x.example", sendsData: true, ...extra });

test("merges repeated leaks and counts them", () => {
  const id = leak("Google", "identity", "Google's ID for your browser", [["auid", "1"]]);
  const tab = { site: "gap.com", pageStart: 0, requests: [req(1, [id]), req(2, [id]), req(3, [id])] };
  const s = summarize(tab);
  assert.equal(s.thisPage.length, 1);
  assert.equal(s.thisPage[0].leaks.length, 1);
  assert.equal(s.thisPage[0].leaks[0].count, 3);
  assert.equal(badgeCount(tab), 1);
});

test("splits this page from earlier on this site, without repeating", () => {
  const viewedA = leak("Meta", "did", "You viewed A");
  const viewedB = leak("Meta", "did", "You viewed B");
  const browserId = leak("Meta", "identity", "Meta's ID for your browser");
  const s = summarize({
    site: "gap.com", pageStart: 100,
    requests: [req(10, [viewedA, browserId]), req(150, [viewedB, browserId])],
  });
  assert.deepEqual(s.thisPage[0].leaks.map(l => l.text), ["You viewed B", "Meta's ID for your browser"]);
  assert.deepEqual(s.earlier[0].leaks.map(l => l.text), ["You viewed A"], "browser ID already shown above");
});

test("orders leaks by kind (did, identity, looking, other); ties keep first appearance", () => {
  const s = summarize({
    site: "gap.com", pageStart: 0,
    requests: [
      req(1, [leak("TikTok", "looking", "page")]),
      req(2, [leak("Meta", "identity", "id"), leak("Meta", "did", "clicked")]),
      req(3, [leak("TikTok", "did", "viewed")]),
    ],
  });
  assert.deepEqual(s.thisPage.map(g => g.company), ["TikTok", "Meta"]);
  assert.deepEqual(s.thisPage[0].leaks.map(l => l.kind), ["did", "looking"]);
  assert.deepEqual(s.thisPage[1].leaks.map(l => l.kind), ["did", "identity"]);
});

test("merges a company's unexplained fields into one line; not counted in the badge", () => {
  const tab = {
    site: "gap.com", pageStart: 0,
    requests: [
      req(1, [leak("Google", "other", "2 other details", [["u_w", "1"], ["u_h", "2"]])]),
      req(2, [leak("Google", "other", "1 other detail", [["oid", "x"]])]),
    ],
  };
  const s = summarize(tab);
  const other = s.thisPage[0].leaks[0];
  assert.equal(other.text, "3 other details we can't interpret yet");
  assert.equal(badgeCount(tab), 0);
});

test("lists known trackers we can't decode, by base domain, this page only", () => {
  const s = summarize({
    site: "gap.com", pageStart: 100,
    requests: [
      req(50, [], { company: "Known tracker", trackerHost: "old.tracker.example" }),
      req(150, [], { company: "Known tracker", trackerHost: "a.criteo.com" }),
      req(160, [], { company: "Known tracker", trackerHost: "b.criteo.com" }),
      req(170, [], { company: "Known tracker", trackerHost: "cdn.shopify.com", sendsData: false }), // a download
    ],
  });
  assert.deepEqual(s.otherTrackers, ["criteo.com"]);
});

test("no tab yet", () => {
  assert.deepEqual(summarize(undefined).thisPage, []);
});

test("drops vaguer duplicates: address-only page line, generic 'a product'", () => {
  const s = summarize({
    site: "gap.com", pageStart: 0,
    requests: [req(1, [
      page("Google", "https://www.gap.com/browse/product.do"),
      page("Google", "https://www.gap.com/browse/product.do", "Sweater | Gap"),
      event("Google", "view", {}),
      event("Google", "view", { ids: ["123"] }),
      page("Meta", "https://www.gap.com/browse/product.do"),
    ])],
  });
  const google = s.thisPage.find(g => g.company === "Google").leaks.map(l => l.text);
  assert.deepEqual(google, ["You viewed product #123", "Which page you're on: “Sweater | Gap”"]);
  const meta = s.thisPage.find(g => g.company === "Meta").leaks.map(l => l.text);
  assert.deepEqual(meta, ["Which page you're on: www.gap.com/browse/product.do"], "kept when no titled version");
});

test("companies that learned the most come first", () => {
  const s = summarize({
    site: "gap.com", pageStart: 0,
    requests: [
      req(1, [leak("Pinterest", "did", "a")]),
      req(2, [leak("Meta", "did", "b"), leak("Meta", "identity", "c")]),
    ],
  });
  assert.deepEqual(s.thisPage.map(g => g.company), ["Meta", "Pinterest"]);
});

test("keeps the most specific product line: named > product # > an item", () => {
  const s = summarize({
    site: "shop.example", pageStart: 0,
    requests: [req(1, [
      event("Google", "view", { price: "$229.00" }),
      event("Google", "view", { ids: ["COR-1"], price: "$229.00" }),
      event("Google", "view", { names: ["Sheet Set"], variants: ["Night Sky / Queen"], price: "$229.00" }),
      event("Google", "cart", { ids: ["COR-1"] }),
    ])],
  });
  assert.deepEqual(s.thisPage[0].leaks.map(l => l.text),
    ["You viewed “Sheet Set” (Night Sky / Queen) ($229.00)", "You added product #COR-1 to your cart"]);
});

test("earlier facts keep recipients not already shown on this page", () => {
  const email = r => ({ ...leak("Other trackers", "identity", "Your email address, unscrambled"), recipients: [r] });
  const s = summarize({ site: "shop.example", pageStart: 100, requests: [req(10, [email("shopify.com")]), req(150, [email("yotpo.com")])] });
  assert.deepEqual(s.thisPage[0].leaks[0].recipients, ["yotpo.com"]);
  assert.deepEqual(s.earlier[0].leaks[0].recipients, ["shopify.com"]);
});

test("vaguer lines are dropped by topic, not wording; lines without a topic are always kept", () => {
  const s = summarize({
    site: "shop.example", pageStart: 0,
    requests: [req(1, [
      leak("Meta", "did", "You looked at an item", [], { topic: "view", detail: 1 }),
      leak("Meta", "did", "You viewed “Pink Tee”", [], { topic: "view", detail: 3 }),
      leak("Meta", "did", "You clicked the “Add to bag” button"),
      leak("Meta", "did", "You clicked a button"),
    ])],
  });
  assert.deepEqual(s.thisPage[0].leaks.map(l => l.text),
    ["You viewed “Pink Tee”", "You clicked the “Add to bag” button", "You clicked a button"]);
});
