import { test } from "node:test";
import assert from "node:assert/strict";
import { decodePersonal } from "../../src/analysis/decoders/personal.js";

const req = (company, host, params) =>
  ({ company, trackerHost: host, topUrl: "https://shop.example/", url: `https://${host}/x`, params: Object.entries(params), body: null });

test("image file names with @ are not email addresses", () => {
  assert.deepEqual(decodePersonal(req("Known tracker", "cdn.tracker.example", { img: "logo@2x.png" })), []);
});

test("hashed email in an email field, for an undecoded tracker", () => {
  const [leak] = decodePersonal(req("Known tracker", "px.criteo.com", { hashed_email: "a".repeat(64) }));
  assert.equal(leak.text, "Your email address, scrambled (hashed). Companies can still match it to your accounts.");
  assert.deepEqual(leak.recipients, ["criteo.com"]);
});

test("same wording as the company decoders, so duplicates merge", () => {
  const [leak] = decodePersonal(req("Meta", "www.facebook.com", { "ud[em]": "me@example.com" }));
  assert.equal(leak.text, "Your email address, unscrambled");
  assert.equal(leak.company, "Meta");
});

test("non-tracker third parties are ignored", () => {
  assert.deepEqual(decodePersonal(req("Other", "fonts.example-cdn.com", { e: "me@example.com" })), []);
});
