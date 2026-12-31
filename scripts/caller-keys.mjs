// The keys of the codes that count users (api/_callers.js), for the package of the next deploy (scripts/deploy_aws.sh):
//   node scripts/caller-keys.mjs KEYS_IN_USE > KEYS
// The ones in use for these four weeks and the next stay, and so do the ones of this week and the three that follow, for the
// links with a code (api/_installs.js). A missing one is made, and the ones of the past end here.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { periodOf, weekOf } from "../api/_callers.js";

export const carryOver = (kept, now = Date.now()) => Object.fromEntries([periodOf(now), periodOf(now, 1),
  ...[0, 1, 2, 3].map((ahead) => `week-${weekOf(now, ahead)}`)]
  .map((period) => [period, kept[period] ?? randomBytes(32).toString("hex")]));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = readFileSync(process.argv[2], "utf8");
  let kept;
  // The parser's own message quotes what it read, and the deploy's log is public.
  try { kept = text ? JSON.parse(text) : {}; } catch { console.error("the caller keys in use cannot be read"); process.exit(1); }
  console.log(JSON.stringify(carryOver(kept)));
}
