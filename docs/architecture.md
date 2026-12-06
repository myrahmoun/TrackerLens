# Architecture

Firefox, Manifest V2, no build step.

```
network ──webRequest (observe only)──▶ recorder ─▶ decoders ─▶ tab store ─▶ summary ─▶ popup, badge
                                                                    └──────────────────▶ inspector
```

## Folders (`src/`)

| Folder | Holds |
|---|---|
| `background/` | Browser plumbing: recorder, tab store, badge, wiring |
| `analysis/` | Pure logic, no browser APIs: company identification, decoders, shared-ID detector, summary, wording |
| `popup/`, `inspector/` | UI pages; `ui/` has what they share |
| `vendor/privacybadger/` | Code and data copied from Privacy Badger |

## Components

| Component | Role |
|---|---|
| **Recorder** (`background/recorder.js`) | Observes every third-party request with `webRequest`, never blocking: URL, parameters, POST body, cookies sent, tab, time. Decodes it on arrival. |
| **Tab store** (`background/tabs.js`) | Requests (with leaks) per tab, in memory; starts fresh on a new site. Tracks when the address last changed, for "this page". |
| **Company identification** (`analysis/companies.js`) | Request domain → Meta, Google, TikTok, Pinterest, known tracker (Privacy Badger's list) or other. Uncovers trackers disguised as the site's subdomains. |
| **Decoders** (`analysis/decoders/`) | Request → leaks (shape in `analysis/leaks.js`). One decoder per company, plus two for any tracker: `urls.js` (search terms, ad-click IDs, campaign tags, page address in addresses sent) and `personal.js` (email addresses). Facts from undecoded trackers go to one "Other trackers" card listing recipients. Sentences come from `analysis/wording.js`, so the same fact merges across decoders. |
| **Shared-ID detector** (`analysis/shared-ids.js`) | The same ID-like value (long, random, with digits; Privacy Badger's entropy check) sent to 2+ companies, or taken from the site's cookies by an undecoded tracker. Named from its fields. One-page-only matches are event codes. |
| **Summary** (`analysis/summary.js`) | Merges identical leaks, keeps the most detailed line per topic, splits "this page" from "earlier on this site", groups by company. Lists undecoded trackers that were sent something. |
| **Downloads** (`sendsData` in `analysis/request.js`) | A request sends something about you if it has a body, cookies, a decoded fact, or a web address, email or ID-like value. Others (files with at most `?v=3`-style settings, CORS preflights) are downloads: not counted as tracking. |
| **Popup** | Who got information on this page, IDs shared between companies, then a plain-language card per company. "Show technical details" reveals fields, certainty and send count. |
| **Badge** | Count of facts for the current page. |
| **Inspector** | Raw view of every captured request, with filters and JSON export. Used to write decoders and collect test samples. Hides downloads by default. |

## Not built yet

Page hooks: a content script wrapping `fbq`, `gtag`, `ttq`, `pintrk` to read events before they are encoded. Only needed if decoding requests falls short (and for Safari, if its `webRequest` lacks request bodies).
