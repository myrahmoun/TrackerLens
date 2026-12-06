// Toolbar badge: number of things learned about you on the tab's current page.

import { badgeCount } from "../analysis/summary.js";
import { getTab, onChange } from "./tabs.js";

const DELAY_MS = 300; // batch updates per tab
const pending = new Map();

function update(tabId) {
  pending.delete(tabId);
  const count = badgeCount(getTab(tabId));
  browser.browserAction.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {}); // tab may be gone
}

export function startBadge() {
  browser.browserAction.setBadgeBackgroundColor({ color: "#b3261e" });
  onChange((tabId) => {
    if (!pending.has(tabId)) {
      pending.set(tabId, setTimeout(update, DELAY_MS, tabId));
    }
  });
}
