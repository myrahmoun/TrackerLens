// A leak is one thing a request told a company about you:
//   { company, kind, text, certainty, fields, recipients? }
//   company:    a decoded company ("Meta", "Google", "TikTok", "Pinterest") or OTHER_TRACKERS
//   kind:       "did" (an action) | "looking" (which page) | "identity" (who you are) | "other"
//   text:       plain-language sentence for general users (see wording.js)
//   certainty:  "decoded" (we know what it means) | "detected" (meaning partly inferred)
//               | "unrecognized" (fields we can't interpret)
//   fields:     the raw [key, value] pairs behind it, for the technical view
//   recipients: for OTHER_TRACKERS only, who received it
//   topic, detail: optional. Leaks of one company with the same topic describe the same thing;
//               the summary keeps only those with the highest detail (wording.js DETAIL).

import { otherDetailsText } from "./wording.js";

export const KINDS = ["did", "identity", "looking", "other"]; // display order

// Collects leaks for one request and tracks which fields were explained.
// `technical` matches field names that are plumbing, not information about you; any other
// unexplained field ends up in one "other" leak.
export function leakCollector(company, data, technical) {
  const used = new Set();
  const leaks = [];
  return {
    // `about`: optional { topic, detail } (e.g. from describeEvent or describePage).
    add(kind, text, certainty, keys, about = {}) {
      const fields = keys.filter(k => data.has(k)).map(k => [k, data.get(k)]);
      fields.forEach(([k]) => used.add(k));
      const { topic, detail } = about;
      leaks.push({ company, kind, text, certainty, fields, ...(topic && { topic, detail }) });
    },
    // Mark fields as explained without showing them (e.g. an empty marker).
    skip: (...keys) => keys.forEach(k => used.add(k)),
    finish() {
      const rest = [...data.keys()].filter(k => !used.has(k) && !technical.test(k));
      if (rest.length) {
        leaks.push({
          company, kind: "other", certainty: "unrecognized",
          text: otherDetailsText(rest.length), fields: rest.map(k => [k, data.get(k)]),
        });
      }
      return leaks;
    },
  };
}

// The same fact can come from several places in one request; keep one per kind and text.
export function uniqueLeaks(leaks) {
  return [...new Map(leaks.map(l => [`${l.kind}|${l.text}`, l])).values()];
}
