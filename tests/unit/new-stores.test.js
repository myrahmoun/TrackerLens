// Real requests from gymshark.com and brooklinen.com (personal values faked), through the full pipeline.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decode } from "../../src/analysis/decoders/index.js";

const fx = JSON.parse(fs.readFileSync(new URL("../fixtures/new-stores.json", import.meta.url)));
const texts = (leaks, kind) => leaks.filter(l => l.kind === kind).map(l => l.text);

test("brooklinen: batched Google Analytics events, with the product variant", () => {
  const did = texts(decode(fx.ga4_batch_variant), "did");
  assert.ok(did.includes("You viewed “Luxe Sateen Core Sheet Set” (Tandem Stripe in Night Sky / Queen) ($229.00)"), did.join("\n"));
});

test("brooklinen: Floodlight add-to-cart amount is not called a purchase", () => {
  const did = texts(decode(fx.floodlight_add_to_cart), "did");
  assert.deepEqual(did, ["A shopping amount: $229.00"]);
});

test("brooklinen: email sent unscrambled to Yotpo (an undecoded tracker)", () => {
  const leak = decode(fx.yotpo_email).find(l => l.kind === "identity");
  assert.equal(leak.text, "Your email address, unscrambled");
  assert.equal(leak.company, "Other trackers");
  assert.deepEqual(leak.recipients, ["yotpo.com"]);
});

test("gymshark: Meta's repeated fields without cd[…] count as explained", () => {
  const leaks = decode(fx.meta_duplicate_fields);
  assert.ok(texts(leaks, "did").some(t => t.startsWith("You viewed “gymshark x analis zip up hoodie”")));
  const other = leaks.find(l => l.kind === "other")?.fields.map(([k]) => k) || [];
  assert.ok(!other.includes("content_name") && !other.includes("value"), other.join(","));
});
