// Entry point: record (from the recorder) -> list of leaks.
//
// A leak is { company, kind, text, certainty, fields, recipients? }:
//   company:    "Meta" | "Google" | "TikTok" | "Pinterest" | "Other trackers"
//   kind:       "did" (an action) | "looking" (which page) | "identity" (who you are) | "other"
//   text:       plain-language sentence for general users
//   certainty:  "decoded" (we know what it means) | "detected" (meaning partly inferred)
//               | "unrecognized" (fields we can't interpret)
//   fields:     the raw [key, value] pairs behind it, for the technical view
//   recipients: for "Other trackers" only, who received it

import { decodeGoogle } from "./google.js";
import { decodeMeta } from "./meta.js";
import { decodePinterest } from "./pinterest.js";
import { decodeTikTok } from "./tiktok.js";
import { decodePersonal } from "./personal.js";
import { decodeUrls } from "./urls.js";

const DECODERS = {
  Meta: decodeMeta,
  Google: decodeGoogle,
  TikTok: decodeTikTok,
  Pinterest: decodePinterest,
};

// Company decoder (if any), plus what the web addresses it received reveal, plus email addresses.
export function decode(record) {
  return [...(DECODERS[record.company]?.(record) ?? []), ...decodeUrls(record), ...decodePersonal(record)];
}
