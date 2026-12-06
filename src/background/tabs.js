// Tab store: recorded requests per tab, in memory. A tab starts fresh when it moves to a new site.

const MAX_REQUESTS_PER_TAB = 5000;

// tabId -> { site, generation, pageStart, requests: [] }
// pageStart: when the address last changed (page load or in-page navigation), for "this page".
const tabs = new Map();
// Bumped on every change to a record, so the inspector can fetch only what changed.
let version = 0;
// Bumped whenever a tab's list is replaced, so the inspector knows to start over.
let generation = 0;
const listeners = [];

function notify(tabId) {
  listeners.forEach(fn => fn(tabId));
}

function tabFor(tabId, site) {
  let tab = tabs.get(tabId);
  if (!tab || tab.site !== site) {
    tab = { site, generation: ++generation, pageStart: 0, requests: [] };
    tabs.set(tabId, tab);
  }
  return tab;
}

// Called with a tabId whenever that tab gets new leaks or a new page.
export function onChange(listener) {
  listeners.push(listener);
}

// Marks a record as changed (call after updating it).
export function touch(record) {
  record.version = ++version;
}

// A page load in the tab.
export function startPage(tabId, site, time) {
  tabFor(tabId, site).pageStart = time;
  notify(tabId);
}

// An in-page navigation (e.g. pushState): a new "this page" if the tab is still on `site`.
export function navigateWithinSite(tabId, site, time) {
  const tab = tabs.get(tabId);
  if (tab?.site === site) {
    tab.pageStart = time;
    notify(tabId);
  }
}

export function addRecord(tabId, site, record) {
  const tab = tabFor(tabId, site);
  touch(record);
  tab.requests.push(record);
  if (tab.requests.length > MAX_REQUESTS_PER_TAB) {
    tab.requests.shift();
  }
  if (record.leaks.length) {
    notify(tabId);
  }
}

export function removeTab(tabId) {
  tabs.delete(tabId);
}

export function clearTab(tabId) {
  const tab = tabs.get(tabId);
  if (tab) {
    tab.requests = [];
    tab.generation = ++generation;
    notify(tabId);
  }
}

export function getTab(tabId) {
  return tabs.get(tabId);
}

export function getTabInfo(tabId) {
  const tab = tabs.get(tabId);
  return tab ? { site: tab.site, count: tab.requests.length } : null;
}

// Records changed since `sinceVersion`. A new `generation` means the list was replaced.
export function getChanges(tabId, sinceVersion) {
  const tab = tabs.get(tabId);
  if (!tab) {
    return { generation: 0, version, records: [] };
  }
  return { generation: tab.generation, version, records: tab.requests.filter(r => r.version > sinceVersion) };
}
