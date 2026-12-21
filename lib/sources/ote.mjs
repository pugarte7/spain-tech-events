// OpenTechEvents feeds. Only the Spanish records of international feeds
// belong here. Local date-times are on each organiser's clock.
import { cityIn, localIso } from "../classify.mjs";

function record(e, feed, source, trusted) {
  const address = e.location?.address ?? {}, zone = e.timezone ?? "Europe/Madrid";
  // Community Builders assigns opaque identifiers that look like event URLs.
  // The recurring meetings have a public series page and restricted access.
  const monthly = source === "communitybuilders" && e.partOf?.name === "Encuentro mensual de Community Builders";
  const page = e.url ?? e.partOf?.url ?? e.id, original = e.source?.url ?? e.eligibility?.url ?? null;
  const online = e.attendanceMode === "online";
  const prices = (Array.isArray(e.offers) ? e.offers : []).filter((o) => Number.isFinite(o?.price) && o.price >= 0);
  const lowest = prices.sort((a, b) => a.price - b.price)[0];
  const cfp = e.cfp, closes = cfp?.closesAt ?? cfp?.endDate ?? cfp?.deadline;
  const date = (value) => value && localIso(value, zone);
  return {
    source, source_id: e.id ?? page, title: e.name, url: page, register_url: original !== page ? original : null,
    start: date(e.startDate), end: date(e.endDate), city: online ? null : (address.city ?? address.locality)?.split(",")[0].trim() || cityIn(address.street),
    country: address.country, region_hint: address.region ?? null, place_text: address.street ?? null,
    venue: online ? null : e.location?.venue ?? null, address: online ? null : address.street ?? null, online,
    lat: online ? null : e.location?.geo?.lat, lon: online ? null : e.location?.geo?.lon,
    organizer: e.organizers?.[0]?.name ?? feed.organizers?.[0]?.name ?? null,
    description: e.translations?.es?.description || e.description || null,
    keywords: (e.tags ?? []).join(" "), price_min: lowest?.price, currency: lowest?.currency,
    free: lowest ? lowest.price === 0 : null, registration: e.eligibility?.type === "members-only" ? "members_only" : null,
    cfp_url: cfp?.url ?? null, cfp_start: date(cfp?.opensAt),
    cfp_end: cfp?.["confwatch:closesAtPrecision"] === "date" ? closes?.slice(0, 10) : date(closes),
    fallback_type: ["techconf", "confwatch"].includes(source) ? "conference" : undefined, trusted: trusted || monthly,
  };
}

export function parse(feed, source, trusted = true) {
  if (!Array.isArray(feed?.events)) throw new Error("Missing OpenTechEvents list");
  return feed.events.flatMap((e) => {
    if (!e?.name || !e.startDate || /^(cancelled|canceled|postponed)$/i.test(e.status)) return [];
    const country = e.location?.address?.country;
    if ((country || source === "confwatch") && !/^(es|esp|españa|spain)$/i.test(country)) return [];
    // Let the pipeline count an invalid record without losing its neighbours.
    try { return [record(e, feed, source, trusted)]; } catch { return [null]; }
  });
}

export const feed = (source, url, trusted = true) => ({ crawl: async (http) => parse(await http.json(url), source, trusted) });
