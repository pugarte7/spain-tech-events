// OpenTechEvents feeds. Only the Spanish records of international feeds
// belong here. Local date-times are on each organiser's clock.
import { cityIn, localIso, norm } from "../classify.mjs";
import { textOf } from "../html.mjs";

/** ConfWatch lists the days of one conference apart, all at the main day's venue:
 * "Bilbostack 2027 — La Previa" is held elsewhere, "Píntega Conf 2027 — Píntega Conf '27" is the conference. */
function part(e) {
  const [whole, own] = e.partOf?.type === "multipart" ? e.name.split(" — ") : [];
  if (!own) return e;
  const brand = (s) => norm(s).replace(/20\d\d|['’]\d\d/g, "").trim();
  return brand(whole) === brand(own) ? { ...e, name: whole } : { ...e, location: { address: e.location?.address } };
}

function record(e, feed, source, trusted) {
  e = part(e);
  const address = e.location?.address ?? {}, zone = e.timezone ?? "Europe/Madrid";
  // Community Builders assigns opaque identifiers that look like event URLs.
  // The recurring meetings have a public series page and restricted access.
  const monthly = source === "communitybuilders" && e.partOf?.name === "Encuentro mensual de Community Builders";
  const page = e.url ?? e.partOf?.url ?? e.id, original = e.source?.url ?? e.eligibility?.url ?? null;
  const online = e.attendanceMode === "online";
  const prices = (Array.isArray(e.offers) ? e.offers : []).filter((o) => Number.isFinite(o?.price) && o.price >= 0);
  // The price for anybody: not the student's, a group's or a video stream's.
  const open = prices.filter((o) => !/estudiant|student|grupo|group|streaming/i.test(o.name ?? ""));
  const lowest = (open.length ? open : prices).sort((a, b) => a.price - b.price)[0];
  const cfp = e.cfp, closes = cfp?.closesAt ?? cfp?.endDate ?? cfp?.deadline;
  const date = (value) => value && localIso(value, zone);
  return {
    source, source_id: e.id ?? page, title: e.name.replace(/^PyCam /, "PyCamp "), url: page, register_url: original !== page ? original : null,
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

const MONTHS = ["ene|jan|xan|gen", "feb|febr", "mar", "abr|apr", "may|mai|maig", "jun|xun", "jul|xul", "ago|aug", "sep|set", "oct|out", "nov", "dic|dec|des"];
/** Whether a page gives this day of this year: "15–17 September 2027", "del 18 al 20 de octubre de 2027". */
export function names(html, date) {
  const text = norm(textOf(html)), [year, month, day] = date.slice(0, 10).split("-").map(Number);
  const word = `(?:${MONTHS[month - 1]})[a-z]*`, th = "(?:st|nd|rd|th)?";
  return text.includes(date.slice(0, 10)) || (new RegExp(`\\b${year}\\b|['’]${year % 100}\\b`).test(text) &&
    new RegExp(`\\b${day}${th}(?:\\s*(?:-|–|—|y|e|i|a|al|and|to|·|,)\\s*(?:el\\s+)?\\d{1,2}${th})*\\s*(?:de |d['’]|of )?${word}\\b(?!\\s*(?:de |del )?(?!${year})20\\d\\d)|\\b${word}\\s+${day}${th}\\b`).test(text));
}
// ConfWatch gives a day to conferences that have only announced a month, some
// marked as tentative and some described with last year's page. Their own page decides.
const guessed = (e) => {
  const years = `${e.description ?? ""} ${e.translations?.es?.description ?? ""}`.match(/\b20\d\d\b/g) ?? [];
  return e.status === "tentative" || (years.length > 0 && !years.includes(e.startDate.slice(0, 4)));
};

// Each feed is one file with everything, so what is not in it has been taken out.
export const feed = (source, url, trusted = true) => ({ complete:true, crawl: async (http) => {
  const list = await http.json(url), records = parse(list, source, trusted);
  if (source !== "confwatch") return records;
  const unsure = new Map(list.events.filter((e) => e?.name && e.startDate && guessed(e)).map((e) => [e.id, e.startDate]));
  const kept = await Promise.all(records.map(async (event) => {
    if (!event || !unsure.has(event.source_id)) return event;
    try { return names(await http.text(event.url), unsure.get(event.source_id)) ? event : undefined; } catch { return undefined; }
  }));
  return kept.filter((event) => event !== undefined);
} });
