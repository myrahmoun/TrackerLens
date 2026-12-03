# Parking note (updated 2026-11-30, temporary)

## Where we are

- Recorder, inspector, all four decoders (Meta, Google, TikTok, Pinterest) done and tested.
- **Popup done** (`src/popup/`, `src/background/summary.js`): who got information → IDs shared between companies → card per company; "Earlier on this site"; technical-details toggle; toolbar count. Checked against the real Gap sample.
- **ID detector done** (`src/decoders/ids.js`): Gap's customer ID → Meta, TikTok, Amazon-hosted server; Gap's visitor ID → Google, New Relic, Tealium. Uses the new `cookies` permission to name source cookies.
- **URL decoder done** (`src/decoders/urls.js`): Pinterest and 5 undecoded trackers learned you came from a Google ad; 13 undecoded trackers got the page address.
- **Tested on 4 stores** (samples in `samples/`): gap.com, gymshark.com (Shopify), dickssportinggoods.com, brooklinen.com (email signup). Fixes from them: email detector, batched Google Analytics events with product variants, Meta's duplicated fields, more plumbing fields, clearer wording. Regression fixture: `tests/fixtures/new-stores.json`.
- Highlights: Brooklinen sent your email **unscrambled** to Yotpo and Shopify; TikTok got a hashed email at Gymshark; at Dick's, Criteo received Meta's browser ID and your search (“shoes”) went to Meta, Google and 17 other trackers.
- All green: `npm test` (72), `npm run test:e2e` (3), `npm run lint` (0 warnings).

## Next steps

All planned components are built and checked on 4 stores, including search (Dick's). The basic version in `docs/goals.md` is done. Next:
- Decide name/ID, then prepare a store build (`npm run build`).

## Open questions

1. Name and add-on ID ("Tracker Lens" / `tracker-lens@example.org` are placeholders).
2. Ship the inspector? It's now linked from the popup as "All requests". (Leaning: yes.)
3. Commit pending: fixes from the 3 new stores.
4. Firefox's pending update blocked test launches (admin prompts); test profiles now disable update checks.
