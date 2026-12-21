// Recompute on demand. A feed's raw record count includes duplicates and
// expired sessions, and a multi-venue event can appear in several provinces.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { listFilters } from "../api/_discovery.js";
import { PROVINCES } from "../api/_municipalities.js";

const cities = ["Ceuta", "Melilla"];
const provinces = PROVINCES.filter(p => !cities.includes(p));
export function coverage(index, now = new Date()) {
  const f = listFilters(index, { now });
  const missing = provinces.filter(p => !f.provinces[p]);
  const sparse = provinces.filter(p => f.provinces[p] === 1);
  const local = cities.filter(p => f.provinces[p]);
  const reports = Object.entries(f.sources ?? {});
  return {
    active:f.total, distinct_series:f.distinct_series, online:f.online, in_person:f.total - f.online,
    localities:Object.keys(f.cities).length, provinces:provinces.length - missing.length, missing,
    single_listing:sparse, autonomous_cities:local, communities:f.communities.total, active_communities:f.communities.with_events,
    feeds:reports.length, stale:reports.filter(([,r]) => r.stale).map(([name]) => name),
    partial:reports.filter(([,r]) => !r.stale && (r.warning || r.invalid)).map(([name]) => name),
  };
}

export function geographicSummary(index) {
  const stats = coverage(index, new Date(index.generated_at));
  return [
    stats.active + " upcoming dates in " + stats.distinct_series + " series, " + stats.online + " online",
    stats.localities + " localities, " + stats.provinces + "/" + provinces.length + " provinces with in-person events",
    "Autonomous cities with in-person events — " + (stats.autonomous_cities.join(", ") || "none"),
    "Provinces without in-person events — " + (stats.missing.join(", ") || "none"),
    "Provinces with only one listing — " + (stats.single_listing.join(", ") || "none"),
  ].join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = JSON.parse(readFileSync(process.argv[2] ?? "data/events.json", "utf8"));
  console.log(JSON.stringify(coverage(index),null,2));
}
