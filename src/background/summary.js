// Turns a tab's recorded requests into what the popup shows. Pure: no browser APIs.

import { companyOf, findLinks } from "../decoders/ids.js";
import { OTHER_TRACKERS } from "../decoders/urls.js";

const KIND_ORDER = ["did", "identity", "looking", "other"];

// Merge identical leaks (same company + kind + text). All of a company's "other" leaks merge into one.
function mergeLeaks(entries) {
  const byKey = new Map();
  for (const { leak, time } of entries) {
    const key = leak.kind === "other" ? `${leak.company}|other` : `${leak.company}|${leak.kind}|${leak.text}`;
    let merged = byKey.get(key);
    if (!merged) {
      merged = { ...leak, count: 0, firstTime: time, fieldMap: new Map() };
      byKey.set(key, merged);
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
    if (m.kind === "other") {
      m.text = `${fields.length} other detail${fields.length > 1 ? "s" : ""} we can't interpret yet`;
    }
    return { ...m, fields };
  });
}

// Different requests describe the same thing with different detail. Per company, drop the vaguer version:
// - "Which page you're on: <address>" when a line naming the page title exists;
// - "…a product…" when a specific line with the same start exists (e.g. "You viewed product #123").
const PAGE = "Which page you're on: ";

function tidy(leaks) {
  const vaguer = (l, others) => {
    if (l.kind === "looking" && l.text.startsWith(PAGE) && !l.text.includes("“")) {
      return others.some(o => o.text.startsWith(PAGE) && o.text.includes("“"));
    }
    const i = l.text.indexOf("a product");
    return i >= 0 && others.some(o => o.kind === l.kind && !o.text.includes("a product") &&
      o.text.startsWith(l.text.slice(0, i)));
  };
  return leaks.filter(l => !vaguer(l, leaks.filter(o => o !== l && o.company === l.company)));
}

// [{ company, leaks: [...] }], companies that learned the most first; leaks ordered by kind, then time.
function groupByCompany(leaks) {
  const groups = new Map();
  for (const leak of [...leaks].sort((a, b) => a.firstTime - b.firstTime)) {
    if (!groups.has(leak.company)) {
      groups.set(leak.company, []);
    }
    groups.get(leak.company).push(leak);
  }
  const facts = list => list.filter(l => l.kind !== "other").length;
  return [...groups]
    .map(([company, list]) => ({
      company,
      leaks: list.sort((a, b) =>
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.firstTime - b.firstTime),
    }))
    // Most informed first (stable: ties keep first-appearance order); undecoded trackers last.
    .sort((a, b) => (a.company === OTHER_TRACKERS) - (b.company === OTHER_TRACKERS) || facts(b.leaks) - facts(a.leaks));
}

const keyOf = l => `${l.company}|${l.kind}|${l.kind === "other" ? "" : l.text}`;

/**
 * @param {{site: string, pageStart: number, requests: object[]}} tab  recorder state; requests carry `leaks`
 * @param {{siteCookies?: {name: string, value: string}[]}} options  the site's own cookies, to name ID sources
 * @returns {{site, links: {ids, events}, thisPage, earlier, otherTrackers, badgeCount}}
 */
export function summarize(tab, { siteCookies = [] } = {}) {
  if (!tab) {
    return { site: null, links: { ids: [], events: null }, thisPage: [], earlier: [], otherTrackers: [], badgeCount: 0 };
  }
  const current = [];
  const before = [];
  const pageCompanies = new Set(); // undecoded companies contacted on this page
  const otherTrackers = new Set();
  for (const r of tab.requests) {
    const onThisPage = r.time >= tab.pageStart;
    for (const leak of r.leaks || []) {
      (onThisPage ? current : before).push({ leak, time: r.time });
    }
    if (onThisPage && (r.company === "Known tracker" || r.company === "Other")) {
      pageCompanies.add(companyOf(r));
      if (r.company === "Known tracker") {
        otherTrackers.add(companyOf(r));
      }
    }
  }
  // Shared IDs cover the whole visit; undecoded companies in them count as recipients if contacted on this page.
  const links = findLinks(tab.requests, { site: tab.site, siteCookies });
  [...links.ids, ...(links.events ? [links.events] : [])]
    .flatMap(l => l.companies)
    .filter(c => pageCompanies.has(c))
    .forEach(c => otherTrackers.add(c));
  const thisPage = tidy(mergeLeaks(current));
  const shown = new Set(thisPage.map(keyOf));
  const earlier = tidy(mergeLeaks(before)).filter(l => !shown.has(keyOf(l)));
  return {
    site: tab.site,
    links,
    thisPage: groupByCompany(thisPage),
    earlier: groupByCompany(earlier),
    otherTrackers: [...otherTrackers].sort(),
    badgeCount: thisPage.filter(l => l.kind !== "other").length,
  };
}
