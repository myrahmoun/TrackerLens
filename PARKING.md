# Parking note (updated 2026-11-30, temporary)

## Where we are

- Recorder, inspector, all four decoders (Meta, Google, TikTok, Pinterest) done and tested.
- **Popup done** (`src/popup/`, `src/background/summary.js`): who got information → IDs shared between companies → card per company; "Earlier on this site"; technical-details toggle; toolbar count. Checked against the real Gap sample.
- **ID detector done** (`src/decoders/ids.js`): Gap's customer ID → Meta, TikTok, Amazon-hosted server; Gap's visitor ID → Google, New Relic, Tealium. Uses the new `cookies` permission to name source cookies.
- All green: `npm test` (51), `npm run test:e2e` (3), `npm run lint` (0 warnings).

## Next steps (from `docs/architecture.md` step 3)

- **Generic URL decoder**: e.g. Google's ad-click ID (`gclid`) inside page addresses sent to Pinterest and others; search terms in URLs.
- Try the popup by hand on 2–3 more stores (`npm start`) to catch wording or layout issues.

## Open questions

1. Name and add-on ID ("Tracker Lens" / `tracker-lens@example.org` are placeholders).
2. Ship the inspector? It's now linked from the popup as "All requests". (Leaning: yes.)
3. Commit pending: popup + ID detector.
4. Firefox's pending update blocked test launches (admin prompts); test profiles now disable update checks.
