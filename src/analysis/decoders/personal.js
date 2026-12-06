// Personal-data detector: email addresses in anything a tracker received, for every tracker.
// Wording matches the company decoders, so the same fact merges into one line.

import { reportTo } from "../companies.js";
import { EMAIL, SHA256, sentValues } from "../request.js";
import { personalText } from "../wording.js";

const NOT_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$/i; // "logo@2x.png"
const EMAIL_FIELD = /(e_?mail|(^|[._[])em\]?$)/i;

export function decodePersonal(record) {
  const target = reportTo(record);
  if (!target) {
    return [];
  }
  const plain = [];
  const hashed = [];
  for (const [field, raw] of sentValues(record)) {
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch { /* keep raw */ }
    if (EMAIL.test(value) && !NOT_EMAIL.test(value)) {
      plain.push([field, value]);
    } else if (!target.decoded && EMAIL_FIELD.test(field) && SHA256.test(value)) {
      hashed.push([field, value]); // the four companies' decoders already explain their hashed fields
    }
  }
  const leak = (fields, certainty) => ({
    company: target.company, kind: "identity", certainty, fields, ...target.extra,
    text: personalText("email address", fields[0][1]),
  });
  return [
    ...(plain.length ? [leak(plain, "decoded")] : []),
    ...(hashed.length ? [leak(hashed, "detected")] : []),
  ];
}
