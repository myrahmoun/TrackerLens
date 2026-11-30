// URL decoder: what the web addresses a tracker received reveal (search terms, another company's
// ad-click ID, campaign tags, email addresses). Works for any tracker. No browser APIs.
// Leak shape: see meta.js. Leaks for undecoded trackers go to company "Other trackers",
// with `recipients` naming who received them.

import { companyOf } from "./ids.js";
import { cleanText, sentValues, shortUrl } from "./common.js";
import { getBaseDomain } from "../vendor/privacybadger/basedomain.js";

const DECODED = new Set(["Meta", "Google", "TikTok", "Pinterest"]);
export const OTHER_TRACKERS = "Other trackers";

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
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function baseOf(url) {
  try {
    return getBaseDomain(new URL(url).hostname);
  } catch {
    return null;
  }
}

// Addresses of the site's own pages (and referrers) that the request sent. Other URLs, such as
// tracker requests logged by monitoring tools, describe other trackers, not your browsing.
function addressesSent(record) {
  const site = baseOf(record.topUrl);
  const seen = new Map(); // url -> field
  for (const [field, value] of sentValues(record)) {
    if (/^https?:\/\//.test(value) && !seen.has(value) && (baseOf(value) === site || REFERRER_FIELD.test(field))) {
      seen.set(value, field);
    }
  }
  return seen;
}

export function decodeUrls(record) {
  const decoded = DECODED.has(record.company);
  if (!decoded && record.company !== "Known tracker") {
    return []; // other third parties (fonts, CDNs…) aren't trackers we report on
  }
  const company = decoded ? record.company : OTHER_TRACKERS;
  const recipient = decoded ? record.company : companyOf(record);
  const leaks = [];
  const add = (kind, text, fields) => leaks.push({
    company, kind, text, certainty: "decoded", fields, ...(decoded ? {} : { recipients: [recipient] }),
  });

  for (const [url, field] of addressesSent(record)) {
    let u;
    try {
      u = new URL(url);
    } catch {
      continue;
    }
    const params = [...u.searchParams];
    const fieldsFor = keys => [[field, url], ...params.filter(([k]) => keys.includes(k))];

    for (const [k, v] of params) {
      const key = k.toLowerCase();
      if (SEARCH_KEYS.has(key) && v.trim()) {
        add("did", `You searched for “${cleanText(v)}”`, fieldsFor([k]));
      }
      const owner = CLICK_IDS[key];
      if (owner && owner !== recipient && v.length >= 8) { // placeholders like "N" aren't click IDs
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

  // Undecoded trackers: the page address is often all we can read, and still worth saying.
  if (!decoded) {
    const page = [...addressesSent(record)].find(([url]) => url.split("#")[0] === (record.topUrl || "").split("#")[0]);
    if (page) {
      add("looking", `Which page you're on: ${shortUrl(page[0])}`, [[page[1], page[0]]]);
    }
  }

  // The same fact can come from several addresses in one request (page and referrer).
  const unique = new Map(leaks.map(l => [`${l.kind}|${l.text}`, l]));
  return [...unique.values()];
}
