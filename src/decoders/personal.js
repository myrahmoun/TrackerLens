// Personal-data detector: email addresses in anything a tracker received, for every tracker.
// Wording matches the company decoders, so the same fact merges into one line. No browser APIs.
// Leak shape: see index.js.

import { EMAIL, SHA256, sentValues } from "./common.js";
import { reportTo } from "./companies.js";

const NOT_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$/i; // "logo@2x.png"
const EMAIL_FIELD = /(e_?mail|(^|[._[])em\]?$)/i;

export function decodePersonal(record) {
  const target = reportTo(record);
  if (!target) {
    return [];
  }
  const { company, decoded, extra } = target;
  const plain = [];
  const hashed = [];
  for (const [field, raw] of sentValues(record)) {
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch { /* keep raw */ }
    if (EMAIL.test(value) && !NOT_EMAIL.test(value)) {
      plain.push([field, value]);
    } else if (!decoded && EMAIL_FIELD.test(field) && SHA256.test(value)) {
      hashed.push([field, value]); // the four companies' decoders already explain their hashed fields
    }
  }
  const leaks = [];
  if (plain.length) {
    leaks.push({ company, kind: "identity", text: "Your email address, unscrambled", certainty: "decoded", fields: plain, ...extra });
  }
  if (hashed.length) {
    leaks.push({ company, kind: "identity", certainty: "detected", fields: hashed, ...extra,
      text: "Your email address, scrambled (hashed). Companies can still match it to your accounts." });
  }
  return leaks;
}
