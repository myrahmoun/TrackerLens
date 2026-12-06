// End-to-end: real Firefox + the extension + a fake store served locally.
// Firefox resolves the test hostnames (including www.facebook.com) to this machine,
// so nothing reaches the real internet.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webExt from "web-ext";
import { Builder } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";
import webExtConfig from "../../web-ext-config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXT_ID = "{a6352d27-877e-46c0-871a-f80676be51fc}";
const EXT_UUID = "11111111-2222-3333-4444-555555555555";
const HOSTS = ["shop.test", "other.test", "tracker.test", "www.facebook.com"];
const FBP = "fb.1.1700000000000.987654321987654321";
const GIF = Buffer.from("R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIBAAA=", "base64");

let server, port, driver, artifactsDir;

const STORE_PAGE = () => `<!doctype html><title>loading</title>
<img src="/logo.gif">
<img id="setter" src="http://tracker.test:${port}/set-cookie">
<script>
  document.cookie = "_fbp=${FBP}; path=/"; // the site's own cookie, shared with two trackers below
  document.getElementById("setter").onload = () => {
    const pixel = (url) => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = url; });
    navigator.sendBeacon("http://tracker.test:${port}/beacon",
      JSON.stringify({ event: "add_to_cart", item: "Pink Tee" }));
    Promise.all([
      pixel("http://www.facebook.com:${port}/tr?id=123&ev=AddToCart&cd[content_name]=Pink%20Tee&fbp=${FBP}"),
      pixel("http://tracker.test:${port}/pixel?fbp=${FBP}"),
    ]).then(() => { document.title = "done"; });
  };
</script>`;

function startServer() {
  server = http.createServer((req, res) => {
    if (req.url === "/product") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(STORE_PAGE());
    }
    const headers = { "Content-Type": "image/gif", "Cache-Control": "no-store" };
    if (req.url === "/set-cookie") {
      headers["Set-Cookie"] = "uid=abc12345xyz; Path=/";
    }
    res.writeHead(200, headers);
    res.end(GIF);
  });
  return new Promise(r => server.listen(0, () => {
    port = server.address().port;
    r();
  }));
}

async function buildExtension() {
  artifactsDir = fs.mkdtempSync(path.join(os.tmpdir(), "tracker-lens-"));
  const { extensionPath } = await webExt.cmd.build(
    { sourceDir: path.join(ROOT, webExtConfig.sourceDir), artifactsDir, overwriteDest: true },
    { shouldExitProgram: false });
  return extensionPath;
}

// Asks the background script (from the inspector) for everything recorded on the tab showing `host`.
async function getRecords(host) {
  return driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    (async () => {
      const tabs = await browser.runtime.sendMessage({ type: "listTabs" });
      const tab = tabs.find(t => new URL(t.url).hostname === ${JSON.stringify(host)});
      if (!tab) return done([]);
      const res = await browser.runtime.sendMessage({ type: "getChanges", tabId: tab.tabId, sinceVersion: 0 });
      done(res.records);
    })().catch(e => done({ error: String(e) }));
  `);
}

// WebDriver can't navigate to moz-extension:// pages, so open the tab from Firefox's own (chrome) context.
async function openExtensionPage(pagePath) {
  await driver.setContext(firefox.Context.CHROME);
  await driver.executeScript(`
    gBrowser.selectedTab = gBrowser.addTab(arguments[0], {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });`, `moz-extension://${EXT_UUID}/${pagePath}`);
  await driver.setContext(firefox.Context.CONTENT);
  const handles = await driver.getAllWindowHandles();
  await driver.switchTo().window(handles[handles.length - 1]);
}

async function waitFor(fn, timeoutMs = 10000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) {
      return value;
    }
    if (Date.now() > end) {
      throw new Error("timed out");
    }
    await new Promise(r => setTimeout(r, 200));
  }
}

before(async () => {
  await startServer();
  const options = new firefox.Options()
    .addArguments("-headless")
    .setPreference("network.dns.localDomains", HOSTS.join(","))
    .setPreference("network.trr.mode", 5) // no DNS-over-HTTPS, so localDomains applies
    .setPreference("network.stricttransportsecurity.preloadlist", false) // allow http://www.facebook.com
    .setPreference("app.update.disabledForTesting", true) // no update checks (they can prompt for admin access)
    .setPreference("app.update.auto", false)
    .setPreference("dom.security.https_first", false)
    .setPreference("dom.security.https_first_schemeless", false)
    .setPreference("extensions.webextensions.uuids", JSON.stringify({ [EXT_ID]: EXT_UUID }));
  // --allow-system-access lets openExtensionPage() use Firefox's chrome context.
  const service = new firefox.ServiceBuilder().addArguments("--allow-system-access");
  driver = await new Builder().forBrowser("firefox")
    .setFirefoxOptions(options).setFirefoxService(service).build();
  await driver.installAddon(await buildExtension(), true);
});

after(async () => {
  await driver?.quit();
  server?.close();
  if (artifactsDir) {
    fs.rmSync(artifactsDir, { recursive: true, force: true });
  }
});

test("records third-party requests with params, body and cookies", async () => {
  const storeTab = await driver.getWindowHandle();
  await driver.get(`http://shop.test:${port}/product`);
  await waitFor(async () => (await driver.getTitle()) === "done");

  await openExtensionPage("inspector/inspector.html");

  const records = await waitFor(async () => {
    const rs = await getRecords("shop.test");
    assert.ok(!rs.error, rs.error);
    return rs.length >= 4 && rs.every(r => r.status) ? rs : null;
  });

  // First-party requests are not recorded.
  assert.ok(!records.some(r => r.host === "shop.test"));

  const meta = records.find(r => r.company === "Meta");
  assert.ok(meta, "Meta request recorded");
  assert.deepEqual(meta.params, [["id", "123"], ["ev", "AddToCart"], ["cd[content_name]", "Pink Tee"], ["fbp", FBP]]);
  assert.equal(meta.status, "200");

  const beacon = records.find(r => r.url.endsWith("/beacon"));
  assert.equal(beacon.method, "POST");
  assert.equal(beacon.type, "beacon");
  assert.deepEqual(JSON.parse(beacon.body.value), { event: "add_to_cart", item: "Pink Tee" });

  const pixel = records.find(r => r.url.includes("/pixel"));
  assert.equal(pixel.company, "Other");
  assert.deepEqual(pixel.cookies, [["uid", "abc12345xyz"]]);

  // The inspector shows them too.
  const summary = await waitFor(async () => {
    const text = await driver.findElement({ id: "summary" }).getText();
    return text.includes("Meta: 1") ? text : null;
  });
  assert.match(summary, /Other: 3/);

  await driver.switchTo().window(storeTab);
});

test("starts fresh when the tab moves to a different site", async () => {
  await driver.get(`http://other.test:${port}/product`);
  await waitFor(async () => (await driver.getTitle()) === "done");

  const handles = await driver.getAllWindowHandles();
  await driver.switchTo().window(handles[1]);
  const records = await waitFor(async () => {
    const rs = await getRecords("other.test");
    return rs.length >= 4 ? rs : null;
  });
  assert.ok(records.every(r => r.topUrl.includes("other.test")), "no records left over from shop.test");
});

test("popup shows what the page told trackers, and the toolbar count", async () => {
  // The store tab now shows other.test (previous test). Find its tab id from an extension page.
  const tabId = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    browser.runtime.sendMessage({ type: "listTabs" })
      .then(tabs => done(tabs.find(t => new URL(t.url).hostname === "other.test").tabId));
  `);
  await openExtensionPage(`popup/popup.html?tab=${tabId}`);

  const meta = await waitFor(async () => {
    const cards = await driver.findElements({ css: ".company" });
    for (const card of cards) {
      const text = await card.getText();
      if (text.startsWith("Meta")) {
        return text;
      }
    }
    return null;
  });
  assert.match(meta, /What you did\s+You added “Pink Tee” to your cart/i);

  // The ID detector links the cookie value sent to two companies, names it, and names the cookie.
  assert.match(await driver.findElement({ id: "shared-list" }).getText(),
    /^Meta's ID for your browser \(cookie “_fbp”\)\s+→ Meta, tracker\.test/);
  assert.equal(await driver.findElement({ id: "headline" }).getText(), "These companies got information about you on this page");
  assert.match(await driver.findElement({ id: "recipients" }).getText(), /^Meta · 2 things$/);

  // Technical details are hidden until switched on.
  const tech = await driver.findElement({ css: ".company .tech" });
  assert.equal(await tech.isDisplayed(), false);
  await driver.findElement({ id: "technical" }).click();
  assert.equal(await tech.isDisplayed(), true);
  assert.match(await tech.getText(), /cd\[content_name\]\s+Pink Tee/);

  const badge = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    browser.browserAction.getBadgeText({ tabId: ${tabId} }).then(done);
  `);
  assert.equal(badge, "2"); // cart item + Meta browser ID
});
