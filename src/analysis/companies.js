// Which company a request goes to, and how to name it. Tracker data is passed in via setData().

import { getBaseDomain, isThirdParty } from "../vendor/privacybadger/basedomain.js";
import mdfp from "../vendor/privacybadger/multiDomainFirstParties.js";
import { KNOWN_TRACKER, OTHER_TRACKERS, UNLISTED, isDecoded } from "./company-names.js";
import { parseUrl } from "./request.js";

// Domains of the decoded companies, matched against the request's base domain.
// `pattern` catches country variants such as google.fr or pinterest.co.uk.
const DOMAINS = {
  Meta: { domains: ["facebook.com", "facebook.net", "fbcdn.net", "instagram.com"] },
  Google: {
    domains: ["google-analytics.com", "googletagmanager.com", "doubleclick.net",
      "googleadservices.com", "googlesyndication.com", "gstatic.com"],
    pattern: /^google\.[a-z.]+$/,
  },
  TikTok: { domains: ["tiktok.com", "tiktokw.us", "tiktokv.com", "ttwstatic.com", "byteoversea.com"] },
  Pinterest: { domains: ["pinimg.com"], pattern: /^pinterest\.[a-z.]+$/ },
};

const domainToCompany = new Map(
  Object.entries(DOMAINS).flatMap(([name, { domains }]) => domains.map(d => [d, name])));

let knownTrackers = new Set();
let cnameDomains = {};

// trackers: list of known tracker domains; cnames: { disguisedHost: realTrackerHost }
export function setData({ trackers, cnames }) {
  knownTrackers = new Set(trackers);
  cnameDomains = cnames;
}

export { getBaseDomain };

export function baseDomainOf(url) {
  const u = parseUrl(url);
  return u ? getBaseDomain(u.hostname) : null;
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

// A decoded company's name, KNOWN_TRACKER or UNLISTED.
export function identify(host) {
  const base = getBaseDomain(host);
  const named = domainToCompany.get(base) ||
    Object.keys(DOMAINS).find(name => DOMAINS[name].pattern?.test(base));
  return named || (isKnownTracker(host) ? KNOWN_TRACKER : UNLISTED);
}

// Domains owned by the same company count as one (e.g. t.co and twitter.com -> x.com).
const owner = new Map(mdfp.multiDomainFirstPartiesArray.flatMap(group => group.map(d => [d, group[0]])));
// Readable names for hosting domains that say nothing on their own.
const FRIENDLY = { "on.aws": "a server on Amazon's cloud (on.aws)" };

// Name to show for the company a recorded request went to.
export function companyOf(record) {
  if (isDecoded(record.company)) {
    return record.company;
  }
  const base = getBaseDomain(record.trackerHost);
  const name = owner.get(base) || base;
  return FRIENDLY[name] || name;
}

// Where a generic decoder's facts about this request belong: the company's own card, the
// OTHER_TRACKERS card (naming the recipient), or nowhere (third parties not known to track).
export function reportTo(record) {
  if (isDecoded(record.company)) {
    return { company: record.company, decoded: true, recipient: record.company, extra: {} };
  }
  if (record.company === KNOWN_TRACKER) {
    const recipient = companyOf(record);
    return { company: OTHER_TRACKERS, decoded: false, recipient, extra: { recipients: [recipient] } };
  }
  return null;
}
