// What of a day's index needs someone to look: events that vanish at once and sources
// that nobody has been able to read. scripts/daily.sh asks before it publishes, and
// scripts/alert.mjs tells the owner.
//
//     node scripts/health.mjs OLD NEW    # says why NEW should not replace OLD, and ends in error
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dayOf } from "../api/_events.js";

// In forty days the total never fell more than 1.4 %, and the worst day lost 6.6 % of the events.
const TOTAL = 0.05, LOST = 0.1;
const idsOf = (e) => [e.id, ...(e.also_ids ?? [])];
const percent = (part, whole) => `${Math.round((part / whole) * 100)} %`;

/** Why the new index has lost too much of the old one, or null. An event that has ended is not lost. */
export function sharpDrop(old, index) {
  const today = dayOf(index.generated_at), known = new Set(index.events.flatMap(idsOf));
  const ahead = old.events.filter((e) => dayOf(e.end ?? e.date) >= today);
  const lost = ahead.filter((e) => !idsOf(e).some((id) => known.has(id))).length;
  const groups = old.communities?.length ?? 0, left = index.communities?.length ?? 0;
  if (index.events.length < ahead.length * (1 - TOTAL)) return `los eventos bajan de ${ahead.length} a ${index.events.length}`;
  if (lost > ahead.length * LOST) return `desaparecen ${lost} de ${ahead.length} eventos (${percent(lost, ahead.length)})`;
  if (left < groups * (1 - TOTAL)) return `las comunidades bajan de ${groups} a ${left}`;
  return null;
}

/** The sources with no good reading yesterday nor today, by any of the two readings of the day. */
export function silentSources(index) {
  const today = Date.parse(dayOf(index.generated_at));
  return Object.entries(index.sources).filter(([, s]) => s.last_ok && today - Date.parse(s.last_ok) >= 2 * 86_400_000)
    .map(([name, { last_ok, error, warning }]) => ({ name, last_ok, error: error ?? warning }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [old, index] = process.argv.slice(2, 4).map((file) => JSON.parse(readFileSync(file, "utf8")));
  const why = sharpDrop(old, index);
  if (why) { console.log(why); process.exit(1); }
}
