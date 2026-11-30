import { setData } from "../decoders/companies.js";
import { clearTab, getChanges, getTabState, getTabSummary, onChange, start } from "./recorder.js";
import { summarize } from "./summary.js";

async function loadData() {
  const get = path => fetch(browser.runtime.getURL(path)).then(r => r.json());
  const [trackers, cnames] = await Promise.all([
    get("vendor/privacybadger/known_trackers.json"),
    get("vendor/privacybadger/cname_domains.json"),
  ]);
  setData({ trackers, cnames });
}

// Register listeners first so no early requests are missed; data fills in a moment later.
start();
loadData();

browser.runtime.onMessage.addListener(async (msg, sender) => {
  // Only our own extension pages may read recorded data.
  if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL(""))) {
    return undefined;
  }
  switch (msg.type) {
  case "listTabs": {
    const open = await browser.tabs.query({});
    return open
      .filter(t => /^https?:/.test(t.url || ""))
      .map(t => ({ tabId: t.id, title: t.title, url: t.url, ...getTabSummary(t.id) }));
  }
  case "getChanges":
    return getChanges(msg.tabId, msg.sinceVersion);
  case "getSummary":
    return summarize(getTabState(msg.tabId), { siteCookies: await siteCookies(msg.tabId) });
  case "clearTab":
    clearTab(msg.tabId);
    return true;
  }
  return undefined;
});

// The site's own (first-party) cookies, so shared IDs can be traced to the cookie they came from.
async function siteCookies(tabId) {
  try {
    const { url } = await browser.tabs.get(tabId);
    if (!/^https?:/.test(url)) {
      return [];
    }
    const cookies = await browser.cookies.getAll({ url, firstPartyDomain: null });
    return cookies.map(c => ({ name: c.name, value: c.value }));
  } catch {
    return [];
  }
}

// Toolbar badge: number of things learned about you on the current page. Updates are batched per tab.
const BADGE_DELAY_MS = 300;
const pendingBadges = new Map();
browser.browserAction.setBadgeBackgroundColor({ color: "#b3261e" });

onChange((tabId) => {
  if (pendingBadges.has(tabId)) {
    return;
  }
  pendingBadges.set(tabId, setTimeout(() => {
    pendingBadges.delete(tabId);
    const count = summarize(getTabState(tabId)).badgeCount;
    browser.browserAction.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {}); // tab may be gone
  }, BADGE_DELAY_MS));
});
