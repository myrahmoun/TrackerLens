// Entry point: record (from the recorder) -> list of leaks. See meta.js for the leak shape.

import { decodeGoogle } from "./google.js";
import { decodeMeta } from "./meta.js";
import { decodePinterest } from "./pinterest.js";
import { decodeTikTok } from "./tiktok.js";

const DECODERS = {
  Meta: decodeMeta,
  Google: decodeGoogle,
  TikTok: decodeTikTok,
  Pinterest: decodePinterest,
};

export function decode(record) {
  return DECODERS[record.company]?.(record) ?? [];
}
