import { test } from "node:test";
import assert from "node:assert/strict";
import { sendsData } from "../../src/analysis/request.js";

test("plain downloads don't count as sending data; IDs, addresses, bodies and cookies do", () => {
  const rec = (url, extra = {}) => ({ url, params: [...new URL(url).searchParams], body: null, cookies: [], leaks: [], ...extra });
  assert.equal(sendsData(rec("https://cdn.shopify.com/theme.js?v=1700000000")), false); // version number
  assert.equal(sendsData(rec("https://cdn.shopify.com/shirt.jpg?width=800&_=1796060785510")), false); // size, timestamp
  assert.equal(sendsData(rec("https://www.googletagmanager.com/gtag/js?id=AW-1069567947")), false); // the store's tag ID
  assert.equal(sendsData(rec("https://px.example/p?vid=01a22d90914300a80989199b1a980505")), true); // an ID
  assert.equal(sendsData(rec("https://px.example/p?page=https%3A%2F%2Fshop.example%2Fshirt")), true); // the page
  assert.equal(sendsData(rec("https://cdn.shopify.com/a.js", { cookies: [["_y", "1"]] })), true);
  assert.equal(sendsData(rec("https://px.example/collect", { body: { kind: "text", value: "x" } })), true);
});
