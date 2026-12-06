# AMO listing draft

Fill in the `[…]` items before submitting. Upload icon: `docs/store/icon-128.png`.

## Basics

| Field | Value |
|---|---|
| Name | Tracker Lens |
| Add-on ID | `{a6352d27-877e-46c0-871a-f80676be51fc}` (permanent; already in `src/manifest.json`) |
| Version | 1.0.0 (set in `src/manifest.json`) |
| Categories | Privacy & Security |
| License | GPL-3.0-or-later |
| Support email / site | `[…]` |
| Homepage | `[GitHub repo URL]` |
| Data collection | None (matches `data_collection_permissions` in the manifest) |

## Summary (max 250 characters)

See what websites tell Meta, Google, TikTok, Pinterest and other trackers about you, in plain language: what you viewed, searched and bought, and the IDs that link it to you. Observes only; never blocks.

## Description

Tracker Lens shows you what the websites you visit tell tracking companies about you.

Open a store, add something to your cart, and click the cat. In plain language, you'll see:

- **Who got information about you** on this page: Meta, Google, TikTok, Pinterest and other trackers.
- **What you did, as they recorded it:** "You added “Luxe Sateen Core Sheet Set” (Night Sky / Queen) ($229.00) to your cart", "You searched for “shoes”".
- **Who you are to them:** their IDs for your browser, your email address (scrambled or not), and whether you came from an ad.
- **What they share with each other:** the same ID for you sent to several companies, so they can combine what each knows.

Turn on "Show technical details" to see the exact data behind every line, or open "All requests" to see every request the page sent.

**What it doesn't do**

- It never blocks or changes anything. Use it alongside a tracker blocker if you want protection.
- Nothing leaves your computer. Records stay in memory and disappear when you close the tab.
- It only sees what your browser sends. Data a store sends from its own servers is invisible to it.
- Detailed decoding covers Meta, Google, TikTok and Pinterest. For other trackers it shows the pages, searches, email addresses and IDs they received.
- Like other extensions, it's off in private windows unless you allow it.

**Built on Privacy Badger**

Tracker Lens reuses parts of EFF's Privacy Badger (domain handling, tracker list, disguised-tracker list, randomness check) under GPLv3. It is not affiliated with or endorsed by EFF.

Source code: `[GitHub repo URL]`

## Notes to reviewer

**Permissions**

- **Access your data for all websites + `webRequest`:** observes requests pages send to third parties and decodes their contents. Observation only: no `webRequestBlocking`, nothing is blocked or modified.
- **`cookies`:** reads the current site's own cookies, read-only, to name where a shared ID came from (e.g. "_fbp").
- **`tabs`:** links each request to its tab and reads the tab's address, for the per-page view and the toolbar count.

**Other**

- No remote code. The extension makes no network requests of its own.
- No minified or bundled code: the package is the source. Third-party code is in `vendor/privacybadger/` (GPLv3, unmodified apart from exports).
- To test: open www.gap.com, view a product, add it to the cart, click the toolbar icon.

## Screenshots to upload

1280×800 recommended. To produce from the samples:

1. Popup on a store page (who got information, shared IDs, a company card).
2. Same with "Show technical details" on.
3. "Other trackers" card with an unscrambled email.
4. The "All requests" inspector.
