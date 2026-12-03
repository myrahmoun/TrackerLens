// Identifies which company a request goes to, and how to name it. No browser APIs;
// data is passed in via setData().

import { getBaseDomain, isThirdParty } from "../vendor/privacybadger/basedomain.js";
import mdfp from "../vendor/privacybadger/multiDomainFirstParties.js";

// Companies we decode. Matched against the request's base domain.
// `pattern` catches country variants such as google.fr or pinterest.co.uk.
const COMPANIES = [
  { name: "Meta", domains: ["facebook.com", "facebook.net", "fbcdn.net", "instagram.com"] },
  {
    name: "Google",
    domains: ["google-analytics.com", "googletagmanager.com", "doubleclick.net",
      "googleadservices.com", "googlesyndication.com", "gstatic.com"],
    pattern: /^google\.[a-z.]+$/,
  },
  { name: "TikTok", domains: ["tiktok.com", "tiktokw.us", "tiktokv.com", "ttwstatic.com", "byteoversea.com"] },
  { name: "Pinterest", domains: ["pinimg.com"], pattern: /^pinterest\.[a-z.]+$/ },
];

// The companies with their own decoder.
export const DECODED_COMPANIES = new Set(COMPANIES.map(c => c.name));
// Card that collects facts about trackers we can't decode.
export const OTHER_TRACKERS = "Other trackers";

const domainToCompany = new Map();
for (const c of COMPANIES) {
  for (const d of c.domains) {
    domainToCompany.set(d, c.name);
  }
}

let knownTrackers = new Set();
let cnameDomains = {};

// trackers: list of known tracker domains; cnames: { disguisedHost: realTrackerHost }
export function setData({ trackers, cnames }) {
  knownTrackers = new Set(trackers);
  cnameDomains = cnames;
}

// Returns the real tracker host if `host` is a disguised (CNAME-cloaked) subdomain.
export function uncloak(host) {
  return Object.hasOwn(cnameDomains, host) ? cnameDomains[host] : null;
}

export function isThirdPartyRequest(requestHost, siteHost) {
  return isThirdParty(requestHost, siteHost) &&
    !mdfp.isMultiDomainFirstParty(getBaseDomain(requestHost), getBaseDomain(siteHost));
}

function isKnownTracker(host) {
  // Seed entries can be full hostnames or base domains; check host and each parent.
  for (let h = host; h.includes("."); h = h.slice(h.indexOf(".") + 1)) {
    if (knownTrackers.has(h)) {
      return true;
    }
  }
  return false;
}

// Returns "Meta" | "Google" | "TikTok" | "Pinterest" | "Known tracker" | "Other".
export function identify(host) {
  const base = getBaseDomain(host);
  const named = domainToCompany.get(base) ||
    COMPANIES.find(c => c.pattern && c.pattern.test(base))?.name;
  if (named) {
    return named;
  }
  return isKnownTracker(host) ? "Known tracker" : "Other";
}

// Domains owned by the same company count as one (e.g. t.co and twitter.com -> x.com).
const owner = new Map(mdfp.multiDomainFirstPartiesArray.flatMap(group => group.map(d => [d, group[0]])));
// Readable names for hosting domains that say nothing on their own.
const FRIENDLY = { "on.aws": "a server on Amazon's cloud (on.aws)" };

// Name to show for the company a recorded request went to.
export function companyOf(record) {
  if (DECODED_COMPANIES.has(record.company)) {
    return record.company;
  }
  const base = getBaseDomain(record.trackerHost);
  const name = owner.get(base) || base;
  return FRIENDLY[name] || name;
}

// Where a generic decoder's facts about this request belong: the company's own card, the
// "Other trackers" card (naming the recipient), or nowhere (non-tracker third parties like CDNs).
export function reportTo(record) {
  if (DECODED_COMPANIES.has(record.company)) {
    return { company: record.company, decoded: true, extra: {} };
  }
  if (record.company === "Known tracker") {
    return { company: OTHER_TRACKERS, decoded: false, extra: { recipients: [companyOf(record)] } };
  }
  return null;
}

export { getBaseDomain };
