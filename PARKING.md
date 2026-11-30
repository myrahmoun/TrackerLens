# Parking note (updated 2026-11-30, temporary)

## Where we are

- Recorder + inspector done and tested.
- **All four decoders done**: `src/decoders/meta.js`, `google.js`, `tiktok.js`, `pinterest.js` (shared `common.js`, entry `index.js`). Tested against real gap.com requests (`tests/fixtures/*-gap.json`, fake IDs) and documented-format cases.
- Sample: `samples/tracker-lens-gap.com-*.json` (gitignored).
- All green: `npm test` (37), `npm run test:e2e` (2), `npm run lint` (0 warnings).

## Learned from the Gap sample

- Meta: no standard `AddToCart`; automatic click tracking reports "clicked the 'Add to Bag' button" instead.
- Google: Ads tags, Floodlight, cookie syncing with Tealium; no Google Analytics. Visit came from a Google ad click (`gclid`). Gap tells Google whether you're a new customer.
- TikTok: same hashed Gap customer ID as Meta; automatic click tracking with screen position; copies the page's product data; separate IPv6 request.
- Pinterest: product views via `pagevisit`; its browser ID; the page URL it receives contains Google's ad-click ID.

## Next step

**Tab store + popup** (first user-facing piece): run decoders on recorded requests, merge identical leaks (Google repeats one fact ~600× per visit), group "On this page" / "Earlier on this site", toolbar badge count.

Then, from `docs/architecture.md` step 3: generic URL decoder (e.g. `gclid` in page URLs sent to other trackers) and ID detector (same hashed customer ID sent to Meta and TikTok).

## Open questions

1. Name and add-on ID ("Tracker Lens" / `tracker-lens@example.org` are placeholders).
2. Ship the inspector as the "technical details" view? (Leaning: yes.)
3. Commit pending: `.gitignore`, `package.json`, `package-lock.json`, `web-ext-config.mjs`, plus all decoder work.
4. One unexplained e2e failure on 2026-11-30 (passed every run since). Watch for a repeat.
