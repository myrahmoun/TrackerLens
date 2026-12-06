// Entry point: recorded request -> list of leaks (shape: see ../leaks.js).

import { decodeGoogle } from "./google.js";
import { decodeMeta } from "./meta.js";
import { decodePersonal } from "./personal.js";
import { decodePinterest } from "./pinterest.js";
import { decodeTikTok } from "./tiktok.js";
import { decodeUrls } from "./urls.js";

const COMPANY_DECODERS = {
  Meta: decodeMeta,
  Google: decodeGoogle,
  TikTok: decodeTikTok,
  Pinterest: decodePinterest,
};

// The company's own decoder (if any), plus what the web addresses it received reveal,
// plus email addresses.
export function decode(record) {
  return [
    ...(COMPANY_DECODERS[record.company]?.(record) ?? []),
    ...decodeUrls(record),
    ...decodePersonal(record),
  ];
}
