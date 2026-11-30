# Parking note (updated 2026-11-30, temporary)

## Where we are

- Recorder, inspector, all four decoders (Meta, Google, TikTok, Pinterest) done and tested.
- **Popup done** (`src/popup/`, `src/background/summary.js`): who got information → IDs shared between companies → card per company; "Earlier on this site"; technical-details toggle; toolbar count. Checked against the real Gap sample.
- **ID detector done** (`src/decoders/ids.js`): Gap's customer ID → Meta, TikTok, Amazon-hosted server; Gap's visitor ID → Google, New Relic, Tealium. Uses the new `cookies` permission to name source cookies.
- **URL decoder done** (`src/decoders/urls.js`): Pinterest and 5 undecoded trackers learned you came from a Google ad; 13 undecoded trackers got the page address.
- All green: `npm test` (58), `npm run test:e2e` (3), `npm run lint` (0 warnings).

## Next steps

All planned components are built. `docs/goals.md` counts the basic version done once it works on 4 test stores; only gap.com is checked so far. Next:
- Pick 3 more test stores and check the popup on each (`npm start`), fixing wording or decoding issues.
- Decide name/ID, then prepare a store build (`npm run build`).

## Open questions

1. Name and add-on ID ("Tracker Lens" / `tracker-lens@example.org` are placeholders).
2. Ship the inspector? It's now linked from the popup as "All requests". (Leaning: yes.)
3. Commit pending: URL decoder (branch `url-decoder`). Branch `popup` not yet merged.
4. Firefox's pending update blocked test launches (admin prompts); test profiles now disable update checks.
