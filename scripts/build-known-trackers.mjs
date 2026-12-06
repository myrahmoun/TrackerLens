// Builds src/vendor/privacybadger/known_trackers.json from Privacy Badger's seed data:
// the domains it classifies as trackers (block / cookieblock).
// Usage: npm run build:trackers [-- path/to/seed.json]   (default: badger/src/data/seed.json)

import fs from "node:fs";

const root = new URL("..", import.meta.url);
const seedPath = process.argv[2] || new URL("badger/src/data/seed.json", root);
const out = new URL("src/vendor/privacybadger/known_trackers.json", root);

const { action_map: actions } = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const domains = Object.keys(actions)
  .filter(d => ["block", "cookieblock"].includes(actions[d].heuristicAction))
  .sort();
fs.writeFileSync(out, `[\n${domains.map(d => JSON.stringify(d)).join(",\n")}\n]\n`);
console.log(`Wrote ${domains.length} domains to ${out.pathname}`);
