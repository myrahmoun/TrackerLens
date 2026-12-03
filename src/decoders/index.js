// Entry point: record (from the recorder) -> list of leaks. See meta.js for the leak shape.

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
