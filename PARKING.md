# Parking note (updated 2026-12-06, temporary)

## Where we are

- Basic version (`docs/goals.md`) done: recorder, inspector, four decoders, URL decoder, email detector, shared-ID detector, popup, toolbar count. Tested on gap.com, gymshark.com, dickssportinggoods.com, brooklinen.com (`samples/`, gitignored).
- Code cleaned up and modularized: pure logic in `src/analysis/`, browser plumbing in `src/background/`. Duplicate lines are now dropped by structured `topic`/`detail` on leaks, not by reading sentence text.
- Plain downloads (no body, cookies, IDs or addresses sent) are no longer counted as tracking: hidden in the inspector by default, left out of the popup's "other trackers".
- Gap re-recorded 2026-12-06 (full export): 973 third-party requests, 681 to trackers carrying data, 4 decoded companies, 33 other trackers, 50 facts.
- All green: `npm test` (74), `npm run test:e2e` (3), `npm run lint` (0 warnings).

## Next steps

1. Review the cleaned-up code.
2. Store release: support contact, repo URL in `docs/store/listing.md`, version 1.0.0, screenshots, then `npm run build` and upload. Add-on ID is set (permanent once uploaded).
3. Paper and slides: update the Gap numbers (above); consider "requests that sent data" as the requests column (Gap 681, Dick's 372, Gymshark 203, Brooklinen 178).
4. Chrome, then Safari (Manifest V3; for Safari, first check whether its `webRequest` exposes request bodies).

## Known issues (deferred)

1. A customer ID sent on only one page is reported as an event code, not a shared ID (Gap 2026-12-06: Meta, TikTok, on.aws). Fix: trust ID-like field names regardless of page count.
2. One company on two unrelated domains looks like two (attn.tv / attentivemobile.com shown sharing an ID). Fix: small owner-alias table.
3. "The page you came from" can be the current page (add-to-cart requests). Skip referrers equal to the page.
4. Pinterest can show the same product view with and without price; Google shows "product #…" next to "The product on this page: “…”".
5. Ideas: drop the `tabs` permission if host permissions suffice; push popup updates instead of polling every second; add ESLint.
