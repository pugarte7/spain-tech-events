// Search centres, never event coordinates. Keep both searches in the original
// ten cities. The rest get one tech query, at most two pages, so the two
// crawlers can also cover every provincial capital, Ceuta and Melilla daily.
const MAIN = [
  ["Madrid", 40.4168, -3.7038], ["Barcelona", 41.3874, 2.1686], ["Valencia", 39.4699, -0.3763],
  ["Sevilla", 37.3891, -5.9845], ["Málaga", 36.7213, -4.4214], ["Bilbao", 43.263, -2.935],
  ["Zaragoza", 41.6488, -0.8891], ["A Coruña", 43.3623, -8.4115], ["Palma", 39.5696, 2.6502],
  ["Las Palmas", 28.1235, -15.4363],
];
const REGIONAL = [
  ["Oviedo", 43.36, -5.85], ["Santander", 43.46, -3.81], ["Valladolid", 41.65, -4.73],
  ["Toledo", 39.86, -4.03], ["Badajoz", 38.88, -6.97], ["Murcia", 37.98, -1.13],
  ["Pamplona", 42.82, -1.64], ["Logroño", 42.46, -2.45], ["Ceuta", 35.89, -5.32], ["Melilla", 35.29, -2.94],
  ["Alicante", 38.35, -0.49], ["Castellón", 39.99, -0.04], ["Santa Cruz de Tenerife", 28.47, -16.25],
  ["San Sebastián", 43.32, -1.98], ["Vitoria", 42.85, -2.67], ["Vigo", 42.24, -8.72],
  ["Santiago de Compostela", 42.88, -8.54], ["Lugo", 43.01, -7.56], ["Ourense", 42.34, -7.86],
  ["Pontevedra", 42.43, -8.64], ["Gijón", 43.54, -5.66], ["Cáceres", 39.48, -6.37],
  ["Almería", 36.84, -2.46], ["Cádiz", 36.53, -6.29], ["Córdoba", 37.89, -4.78],
  ["Granada", 37.18, -3.6], ["Huelva", 37.26, -6.95], ["Jaén", 37.77, -3.79],
  ["Ávila", 40.66, -4.7], ["Burgos", 42.34, -3.7], ["León", 42.6, -5.57], ["Palencia", 42.01, -4.53],
  ["Salamanca", 40.97, -5.66], ["Segovia", 40.95, -4.12], ["Soria", 41.76, -2.47], ["Zamora", 41.5, -5.74],
  ["Albacete", 38.99, -1.86], ["Ciudad Real", 38.99, -3.93], ["Cuenca", 40.07, -2.14],
  ["Guadalajara", 40.63, -3.17], ["Girona", 41.98, 2.82], ["Lleida", 41.62, 0.62],
  ["Tarragona", 41.12, 1.25], ["Huesca", 42.14, -0.41], ["Teruel", 40.34, -1.11],
];

export function searches(ai, pages) {
  return [
    ...MAIN.flatMap(([city, lat, lon]) => ["tech", ai].map((query) => ({ city, lat, lon, query, pages }))),
    ...REGIONAL.map(([city, lat, lon]) => ({ city, lat, lon, query: "tech", pages: 2 })),
  ];
}

export const spanishClock = (zone) => /^(Europe\/Madrid|Atlantic\/Canary|Africa\/Ceuta)$/.test(zone);
export const inSpain = (country) => /^(es|esp|spain|espa[nñ]a)$/i.test(String(country ?? "").trim());

// Keep pages already read if one city, group or provider fails mid-crawl.
// The HTTP client has already retried transient errors. Don't keep requesting
// the same endpoint after a denial, a rate limit or a run of bad responses.
export const blocked = (error) => [401, 403, 405, 429].includes(error?.status);
export async function collect(name, targets, read, { separateHosts = false, allowGone = false, warning } = {}) {
  const records = [], seen = new Set();
  let pages = 0, failed = 0, consecutive = 0, firstError, attempted = 0, stopped = false;
  const add = (events) => {
    // Adjacent searches often return the very same IDs.
    for (const event of events) {
      const key = event.source_id ?? `${event.start}:${event.url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push(event);
    }
    pages++;
  };
  for (const target of targets) {
    attempted++;
    const before = pages;
    try {
      await read(target, add);
      consecutive = 0;
    } catch (error) {
      // Community pages sometimes close. A retired group is not an outage.
      if (allowGone && pages === before && [404, 410].includes(error?.status)) continue;
      failed++;
      firstError ??= error;
      consecutive = pages === before ? consecutive + 1 : 0;
      if (!separateHosts && (blocked(error) || consecutive >= 3)) {
        stopped = true;
        break;
      }
    }
  }
  if (!pages) throw firstError ?? new Error(`${name}: no readable feeds`);
  const skipped = targets.length - attempted;
  const problem = failed && `${name}: ${failed} failed, ${skipped} skipped (${firstError?.message ?? firstError})`;
  return problem || warning ? { records, warning: [warning, problem].filter(Boolean).join("; "), ...(stopped && { stopped }) } : records;
}

export const DIRECTORY = "https://directory.communitybuilders.dev/data/communities.json";

/** Only public links, excluding directory contacts and archived URLs. */
export function activeLinks(directory, identify) {
  const rows = Array.isArray(directory) ? directory : Object.values(directory ?? {}).find(Array.isArray) ?? [];
  const links = new Set();
  for (const row of rows) {
    if (row?.status !== "active") continue;
    for (const entry of [row.communityUrl, ...Object.values(row.urls ?? {})]) {
      const link = identify(typeof entry === "string" ? entry : entry?.url);
      if (link) links.add(link);
    }
  }
  return [...links];
}

/** A directory outage should not prevent reading previously discovered groups. */
export async function directoryLinks(http, extract, { recurring, discovered, limit, now, previous }) {
  const links = new Set();
  let warning;
  try {
    const directory = extract(await http.json(DIRECTORY));
    if (!directory.length) throw new Error("no community links");
    for (const link of directory) links.add(link);
  } catch (error) {
    warning = `directory: ${error.message}`;
    const cached = (previous?.communities ?? []).map((c) => ({ status: "active", communityUrl: c.url, urls: c.socials }));
    for (const link of extract(cached)) links.add(link);
  }
  for (const link of recurring) links.add(link);
  // Rotate when there are more discoveries than the daily request budget.
  const extra = [...new Set(discovered.filter((link) => link && !links.has(link)))];
  const day = now ? Math.floor(now.getTime() / 86_400_000) : 0;
  const start = extra.length > limit ? (day * limit) % extra.length : 0;
  for (let i = 0; i < Math.min(limit, extra.length); i++) links.add(extra[(start + i) % extra.length]);
  return { links: [...links], warning };
}

/** Training centres list ten-week certificates beside their one-day sessions. */
export function withoutLongCourses(result) {
  if (!Array.isArray(result)) return { ...result, records:withoutLongCourses(result.records) };
  return result.filter((e) => e.fallback_type !== "workshop" || !e.end || Date.parse(e.end.slice(0, 10)) - Date.parse(e.start.slice(0, 10)) <= 31 * 86_400_000);
}
