// URL decoder: what the web addresses a tracker received reveal (search terms, another company's
// ad-click ID, campaign tags, email addresses). Works for any tracker.

import { baseDomainOf, reportTo } from "../companies.js";
import { uniqueLeaks } from "../leaks.js";
import { EMAIL, parseUrl, sentValues } from "../request.js";
import { cleanText, describePage, searchText } from "../wording.js";

const SEARCH_KEYS = new Set(["q", "query", "search", "searchterm", "search_term", "search_query", "searchtext", "keyword", "keywords", "k", "text"]);

// Ad-click IDs added to page addresses when you click an ad, by the company that set them.
const CLICK_IDS = {
  gclid: "Google", gbraid: "Google", wbraid: "Google", dclid: "Google",
  fbclid: "Meta", ttclid: "TikTok", epik: "Pinterest",
  msclkid: "Microsoft", twclid: "X (Twitter)", sccid: "Snapchat", li_fat_id: "LinkedIn",
};

const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign"];
// Fields holding the previous page: ref, referrer, http_referrer, ad.ref, Meta's rl, Google's dr.
const REFERRER_FIELD = /(ref|(^|\.)(rl|dr)$)/i;

const withoutHash = url => (url || "").split("#")[0];

// Addresses of the site's own pages (and referrers) that the request sent, as url -> field.
// Other URLs, such as tracker requests logged by monitoring tools, describe other trackers, not you.
function addressesSent(record) {
  const site = baseDomainOf(record.topUrl);
  const seen = new Map();
  for (const [field, value] of sentValues(record)) {
    if (/^https?:\/\//.test(value) && !seen.has(value) && (baseDomainOf(value) === site || REFERRER_FIELD.test(field))) {
      seen.set(value, field);
    }
  }
  return seen;
}

export function decodeUrls(record) {
  const target = reportTo(record);
  if (!target) {
    return [];
  }
  const leaks = [];
  const add = (kind, text, fields, about = {}) =>
    leaks.push({ company: target.company, kind, text, certainty: "decoded", fields, ...about, ...target.extra });

  const addresses = addressesSent(record);
  for (const [url, field] of addresses) {
    const u = parseUrl(url);
    if (!u) {
      continue;
    }
    const params = [...u.searchParams];
    const fieldsFor = keys => [[field, url], ...params.filter(([k]) => keys.includes(k))];

    for (const [k, v] of params) {
      const key = k.toLowerCase();
      if (SEARCH_KEYS.has(key) && v.trim()) {
        add("did", searchText(v), fieldsFor([k]));
      }
      const owner = CLICK_IDS[key];
      if (owner && owner !== target.recipient && v.length >= 8) { // placeholders like "N" aren't click IDs
        add("identity", `That you came from a ${owner} ad (${owner}'s click ID was in the page address)`, fieldsFor([k]));
      }
      if (EMAIL.test(v)) {
        add("identity", "Your email address, unscrambled (it was in the page address)", fieldsFor([k]));
      }
    }
    const campaign = CAMPAIGN_KEYS.map(k => u.searchParams.get(k)).filter(Boolean);
    if (campaign.length) {
      add("looking", `What brought you here: ${campaign.map(c => cleanText(c, 30)).join(" / ")}`, fieldsFor(CAMPAIGN_KEYS));
    }
  }

  // Trackers without a decoder: the page address is often all we can read, and still worth saying.
  if (!target.decoded) {
    const page = [...addresses].find(([url]) => withoutHash(url) === withoutHash(record.topUrl));
    if (page) {
      const { text, ...about } = describePage(page[0]);
      add("looking", text, [[page[1], page[0]]], about);
    }
  }

  return uniqueLeaks(leaks);
}
