# Reuse from Privacy Badger

Source: `badger/` (GPLv3, so our extension is GPLv3 too). Copied into `src/vendor/privacybadger/`; files keep their license headers and credit EFF.

| Copied file | From | Use |
|---|---|---|
| `basedomain.js`, `publicSuffixList.js` | `src/lib/` | A domain's eTLD+1 (`connect.facebook.net` → `facebook.net`), third-party check |
| `multiDomainFirstParties.js` | `src/js/` | One company's domains count as one (`google.com` ↔ `youtube.com`) |
| `cname_domains.json` | `src/data/` | Trackers disguised as the site's own subdomains |
| `entropy.js` | `src/js/utils.js` (`estimateMaxEntropy`) | Does a value look like a random ID |
| `known_trackers.json` | `src/data/seed.json` | Domains Privacy Badger blocks or cookie-blocks (`npm run build:trackers`) |

Not reused: anything for blocking or for repairing pages broken by blocking.
