# Architecture

Firefox, Manifest V2, no build step.

```
page ──hooks──▶ content script ─┐
                                ├─▶ background: recorder ─▶ decoders ─▶ tab store ─▶ popup
network ──webRequest (observe)──┘
```

## Folders (`src/`)

| Folder | Holds |
|---|---|
| `background/` | Browser plumbing: recorder, tab store, wiring |
| `decoders/` | Pure logic, no browser APIs: company identification, per-tracker decoders, URL decoder, ID detector |
| `popup/`, `inspector/` | UI pages |
| `content/` | Page hooks |
| `vendor/privacybadger/` | Code and data copied from Privacy Badger |

## Components

| Component | Role |
|---|---|
| **Recorder** (background) | Observes every third-party request with `webRequest`, never blocking. Captures URL, query, POST body, cookies sent, tab, and timestamp. |
| **Page hooks** (content script → page world) | Wraps `fbq`, `gtag`/`dataLayer`, `ttq`, `pintrk` to capture events as the site sends them, before they are encoded. A backup for requests that are hard to decode. |
| **Tracker identification** | Maps request domain → company (Meta, Google, TikTok, Pinterest, or "other known tracker" from the seed list). Uses Privacy Badger's domain helpers. |
| **Decoders** (one per tracker) | Turn a recorded request into leaks: `{company, kind, text, certainty, fields}`. `kind`: did / looking / identity / other. `certainty`: decoded / detected / unrecognized. Entry point: `decoders/index.js`. |
| **URL decoder** (`decoders/urls.js`) | For any tracker: reads the site's page addresses and referrers it received for search terms, another company's ad-click ID, campaign tags and emails. Undecoded trackers' facts (incl. which page) go to one "Other trackers" card listing recipients. |
| **Email detector** (`decoders/personal.js`) | For every tracker: an email address in any field it received (unscrambled), or a hashed value in an email field of an undecoded tracker. |
| **ID detector** (`decoders/ids.js`) | Finds the same ID-like value (long, random, with digits; Privacy Badger's entropy check) sent to 2+ companies, or taken from the site's cookies by an undecoded tracker. Names it from its fields (customer ID, browser ID…). One-page-only matches are reported as event codes. |
| **Tab store** | Recorder keeps requests (with decoded leaks) per tab, in memory; resets on a new site. `summary.js` merges identical leaks, drops vaguer duplicates, and splits "this page" (since the address last changed) from "earlier on this site". |
| **Popup** | Top to bottom: who got information on this page (companies + other trackers), IDs shared between companies, then a plain-language card per company. "Show technical details" reveals fields, certainty and send count. Toolbar badge: count for the current page. |
| **Inspector** | Raw view of every captured request: for writing decoders, choosing test stores, and as the "technical details" view. |

## Build order

1. Recorder + tracker identification + inspector.
2. Pick the 4 test stores using the inspector.
3. Decoders (Meta → Google → TikTok → Pinterest), generic URL decoder, ID detector.
4. Tab store + popup.
5. Page hooks, where decoding requests alone falls short.
