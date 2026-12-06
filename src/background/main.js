// Background entry point: starts recording, loads tracker data, and answers the extension's pages.

import { setData } from "../analysis/companies.js";
import { summarize } from "../analysis/summary.js";
import { startBadge } from "./badge.js";
import { startRecording } from "./recorder.js";
import { clearTab, getChanges, getTab, getTabInfo } from "./tabs.js";

const isWebPage = url => /^https?:/.test(url || "");

async function loadTrackerData() {
  const get = path => fetch(browser.runtime.getURL(path)).then(r => r.json());
  const [trackers, cnames] = await Promise.all([
    get("vendor/privacybadger/known_trackers.json"),
    get("vendor/privacybadger/cname_domains.json"),
  ]);
  setData({ trackers, cnames });
}

// The site's own (first-party) cookies, so shared IDs can be traced to the cookie they came from.
async function siteCookies(tabId) {
  try {
    const { url } = await browser.tabs.get(tabId);
    if (!isWebPage(url)) {
      return [];
    }
    const cookies = await browser.cookies.getAll({ url, firstPartyDomain: null });
    return cookies.map(c => ({ name: c.name, value: c.value }));
  } catch {
    return [];
  }
}

const HANDLERS = {
  // Inspector: open web pages and how much was recorded on each.
  async listTabs() {
    const open = await browser.tabs.query({});
    return open.filter(t => isWebPage(t.url))
      .map(t => ({ tabId: t.id, title: t.title, url: t.url, ...getTabInfo(t.id) }));
  },
  // Inspector: records changed since the last call.
  getChanges: ({ tabId, sinceVersion }) => getChanges(tabId, sinceVersion),
  // Popup
  getSummary: async ({ tabId }) => summarize(getTab(tabId), { siteCookies: await siteCookies(tabId) }),
  clearTab({ tabId }) {
    clearTab(tabId);
    return true;
  },
};

function onMessage(msg, sender) {
  // Only our own extension pages may read recorded data.
  if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL(""))) {
    return undefined;
  }
  return Object.hasOwn(HANDLERS, msg.type) ? Promise.resolve(HANDLERS[msg.type](msg)) : undefined;
}

// Listen first so no early requests are missed; tracker data fills in a moment later.
startRecording();
startBadge();
loadTrackerData();
browser.runtime.onMessage.addListener(onMessage);
