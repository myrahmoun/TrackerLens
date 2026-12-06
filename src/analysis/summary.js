// Turns a tab's recorded requests into what the popup shows.

import { KNOWN_TRACKER, OTHER_TRACKERS, UNLISTED } from "./company-names.js";
import { companyOf } from "./companies.js";
import { KINDS } from "./leaks.js";
import { findSharedIds } from "./shared-ids.js";
import { otherDetailsText } from "./wording.js";

const isFact = leak => leak.kind !== "other";
const keyOf = l => `${l.company}|${l.kind}|${l.kind === "other" ? "" : l.text}`;

// Merge identical leaks (same company + kind + text). All of a company's "other" leaks merge into one.
function mergeLeaks(entries) {
  const byKey = new Map();
  for (const { leak, time } of entries) {
    let merged = byKey.get(keyOf(leak));
    if (!merged) {
      merged = { ...leak, count: 0, firstTime: time, fieldMap: new Map() };
      byKey.set(keyOf(leak), merged);
    }
    merged.count++;
    if (leak.recipients) {
      merged.recipients = [...new Set([...(merged.recipients || []), ...leak.recipients])].sort();
    }
    for (const [k, v] of leak.fields) {
      merged.fieldMap.set(k, v); // latest value wins
    }
  }
  return [...byKey.values()].map(({ fieldMap, ...m }) => {
    const fields = [...fieldMap];
    return { ...m, fields, ...(m.kind === "other" && { text: otherDetailsText(fields.length) }) };
  });
}

// Different requests describe the same thing with different detail ("an item", "product #123",
// "“Pink Tee”"; a page's address or its title). Per company and topic, keep only the most detailed.
function tidy(leaks) {
  const best = new Map(); // company|topic -> highest detail
  for (const l of leaks.filter(l => l.topic)) {
    const key = `${l.company}|${l.topic}`;
    best.set(key, Math.max(best.get(key) ?? 0, l.detail));
  }
  return leaks.filter(l => !l.topic || l.detail >= best.get(`${l.company}|${l.topic}`));
}

// [{ company, leaks }]: companies that learned the most first, OTHER_TRACKERS last; leaks by kind, then time.
function groupByCompany(leaks) {
  const groups = new Map();
  for (const leak of [...leaks].sort((a, b) => a.firstTime - b.firstTime)) {
    if (!groups.has(leak.company)) {
      groups.set(leak.company, []);
    }
    groups.get(leak.company).push(leak);
  }
  const facts = list => list.filter(isFact).length;
  return [...groups]
    .map(([company, list]) => ({
      company,
      leaks: list.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.firstTime - b.firstTime),
    }))
    // Stable sort: ties keep first-appearance order.
    .sort((a, b) => (a.company === OTHER_TRACKERS) - (b.company === OTHER_TRACKERS) || facts(b.leaks) - facts(a.leaks));
}

// Leaks with their request time, split into this page (since the address last changed) and earlier.
function splitByPage(tab) {
  const thisPage = [];
  const earlier = [];
  for (const r of tab.requests) {
    for (const leak of r.leaks || []) {
      (r.time >= tab.pageStart ? thisPage : earlier).push({ leak, time: r.time });
    }
  }
  return { thisPage, earlier };
}

// Toolbar count: things learned about you on the current page. Cheaper than summarize().
export function badgeCount(tab) {
  return tab ? tidy(mergeLeaks(splitByPage(tab).thisPage)).filter(isFact).length : 0;
}

// Undecoded companies sent something about you on the current page (downloads don't count):
// { trackers: known trackers, all: any of them }.
function undecodedOnPage(tab) {
  const trackers = new Set();
  const all = new Set();
  for (const r of tab.requests) {
    if (r.time >= tab.pageStart && r.sendsData && (r.company === KNOWN_TRACKER || r.company === UNLISTED)) {
      all.add(companyOf(r));
      if (r.company === KNOWN_TRACKER) {
        trackers.add(companyOf(r));
      }
    }
  }
  return { trackers, all };
}

/**
 * @param {{site: string, pageStart: number, requests: object[]}} tab  recorder state; requests carry `leaks`
 * @param {{siteCookies?: {name: string, value: string}[]}} options  the site's own cookies, to name ID sources
 * @returns {{site, sharedIds: {ids, events}, thisPage, earlier, otherTrackers}}
 */
export function summarize(tab, { siteCookies = [] } = {}) {
  if (!tab) {
    return { site: null, sharedIds: { ids: [], events: null }, thisPage: [], earlier: [], otherTrackers: [] };
  }
  const split = splitByPage(tab);
  const thisPage = tidy(mergeLeaks(split.thisPage));

  // Shared IDs cover the whole visit; undecoded companies in them count as recipients if contacted on this page.
  const sharedIds = findSharedIds(tab.requests, { site: tab.site, siteCookies });
  const { trackers, all } = undecodedOnPage(tab);
  [...sharedIds.ids, ...(sharedIds.events ? [sharedIds.events] : [])]
    .flatMap(l => l.companies)
    .filter(c => all.has(c))
    .forEach(c => trackers.add(c));

  // Earlier facts already shown above are left out, except for recipients not listed above.
  const shown = new Map(thisPage.map(l => [keyOf(l), l]));
  const earlier = tidy(mergeLeaks(split.earlier)).flatMap((l) => {
    const above = shown.get(keyOf(l));
    if (!above) {
      return [l];
    }
    const rest = (l.recipients || []).filter(r => !(above.recipients || []).includes(r));
    return rest.length ? [{ ...l, recipients: rest }] : [];
  });

  return {
    site: tab.site,
    sharedIds,
    thisPage: groupByCompany(thisPage),
    earlier: groupByCompany(earlier),
    otherTrackers: [...trackers].sort(),
  };
}
