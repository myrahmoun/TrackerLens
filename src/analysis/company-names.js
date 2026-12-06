// Company categories. No imports, so the popup and inspector can use it without loading
// Privacy Badger's domain data.

// Companies with their own decoder.
export const DECODED_COMPANIES = ["Meta", "Google", "TikTok", "Pinterest"];
// A recorded request's `company` is a decoded company, or one of these:
export const KNOWN_TRACKER = "Known tracker"; // on Privacy Badger's tracker list, no decoder
export const UNLISTED = "Other"; // any other third party (CDNs, fonts, payment…)
// Popup card collecting what known trackers without a decoder received.
export const OTHER_TRACKERS = "Other trackers";

export const isDecoded = company => DECODED_COMPANIES.includes(company);
