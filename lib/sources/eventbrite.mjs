// Eventbrite's JSON-LD lists places and public links. The same page's search
// results provide local times, time zones, cancellations and pagination.
import { localIso, norm } from "../classify.mjs";
import { collect, inSpain, spanishClock } from "../coverage.mjs";
import { jsonLd } from "../http.mjs";
import { nextEdition } from "./confsites.mjs";
const NATIONAL = ["tech", "hackathon", "inteligencia-artificial", "software", "conferencia-tecnologia",
  "ciberseguridad", "ai", "artificial-intelligence", "science-and-tech--events", "programacion", "robotica",
  "cloud", "python", "cybersecurity", "data-science", "desarrollo-web", "blockchain", "devops", "videojuegos"];
const CITIES = ["madrid", "barcelona", "valencia", "malaga", "sevilla", "bilbao", "alicante", "zaragoza",
  "murcia", "granada", "a-coruna", "palma", "las-palmas-de-gran-canaria", "vigo", "santa-cruz-de-tenerife",
  "santander", "pamplona", "valladolid", "gijon", "san-sebastian"];
// Keep the core searches daily. Cycle through the long tail in four days,
// within the retention window, instead of exhausting the site's rate limit.
export function searches(now) {
  const day = Math.floor(now.getTime() / 86400000);
  const rotate = (list, core) => list.filter((_, i) => i < core || i % 4 === day % 4);
  return [...rotate(NATIONAL, 6).map(term => "spain/" + term), ...rotate(CITIES, 6).map(city => `spain--${city}/tech`)];
}

function searchData(html) {
  const match = html.match(/window\.__SERVER_DATA__\s*=\s*(\{[^\n]*\})\s*;/);
  if (!match) return null;
  try { return JSON.parse(match[1])?.search_data?.events; }
  catch { return null; } // the JSON-LD can stand alone
}

function timed(date, day, time, zone) {
  if (date && day && day !== date) return date;
  date ??= day;
  if (!zone || !/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d(:\d\d)?$/.test(time)) return date;
  try { return localIso(`${date}T${time}`, zone); }
  catch { return date; }
}

// What its searches bring that has no place here, by title: networking nights,
// investing, coaching and sales with a technical word in the name; passes and
// workshops of a congress that is already listed; and events that are read from
// the organiser's own site, under another title or on the right date.
const UNWANTED = new RegExp([
  "elevating your potential", "the spark salon", "banca, geopolitica e ia", "ia y coaching", "club de videojuegos", "commercial effectiveness summit",
  "emprendimiento digital · malaga", "interpretar para avanzar", "titulo oficial gratuito",
  "employer ticket", "^inteligencia artificial de alto rendimiento: transforma tu", "^seo en la era de la inteligencia artificial: como conseguir",
  "^sala talent in tech", "^q-expo 20", "^nextgen payments", "^innoday: inteligencia artificial", "^ai и психотерапия",
  "^istqb.* training course", "^portes obertes: cfgs en admin", "^inteligencia artificial: el presente y el futuro de las empresas", "^bitcoin meetup las palmas", "world conference on artificial intelligence in supply chain",
  "^cuidar de los demas", "conference on catalysis", "empresario inmobiliario", "escribir para sanar",
  "^sesion formativa para startups$", "^empatia desde",
].join("|"));
// Called off, and Eventbrite no longer answers to say so.
const CANCELLED = new Set(["1975223987117"]);
// In a room, what starts at ten at night or later and is over by morning is a party, whatever its
// name says. A day-long event listed from midnight is not, nor is a hackathon.
const nightOut = ({ start, end, online, type }) => !online && type !== "hackathon" && /T(?:2[23]|0[0-4]):/.test(start)
  && Date.parse(end) - Date.parse(start) <= 8 * 3_600_000;
export const keepsEvent = (event) => !UNWANTED.test(norm(event.title)) && !CANCELLED.has(eventId(event.url)) && !nightOut(event);

const eventId = (url) => url.match(/(?:-|\/e\/)(\d+)(?:[/?#]|$)/)?.[1] ?? url;

/** A ticket window may cover only the first session. Use an explicit date
 * range if it agrees on the first day. Never infer an end date from a course
 * length or present a presale's acknowledged placeholder as a firm date. */
export function publicSchedule(event) {
  if (typeof event?.start !== "string") return null;
  const text = `${event.title ?? ""} ${event.description ?? ""}`;
  if (/\bfechas? por confirmar|\bdates? (?:tba|tbd|to be (?:announced|confirmed))\b|дате и месту опубликуем позже/iu.test(text)) return null;
  const day = event.start.slice(0, 10);
  // A single-session ticket sometimes has the same end day one year later.
  // Keep the advertised start without blocking a whole year in an agenda.
  if (typeof event.end === "string" && event.end.slice(4, 10) === day.slice(4) && Number(event.end.slice(0, 4)) === Number(day.slice(0, 4)) + 1)
    return { ...event, end: null };
  if (typeof event.end !== "string" || event.end.slice(0, 10) !== day) return event;
  const range = nextEdition(text, day);
  if (range?.[0] === day && range[1] > day) return { ...event, start: day, end: range[1] };
  if (/\b(?:[2-9]|\d{2})[- ](?:days?|d[ií]as?)\b/i.test(event.title)) return { ...event, end: null };
  return event;
}

function record(item, extra = {}) {
  if (typeof item?.url !== "string" || /EventCancell?ed|EventPostponed/i.test(item.eventStatus)) return null;
  if (extra.is_cancelled || extra.is_protected_event || extra.hide_start_date) return null;
  const site = extra.primary_venue?.address ?? {};
  const address = item.location?.address ?? {}, geo = item.location?.geo ?? {};
  const online = extra.is_online_event === true || /online/i.test(item.eventAttendanceMode ?? "") || item.location?.["@type"] === "VirtualLocation";
  const zone = extra.timezone || item.eventSchedule?.scheduleTimezone;
  // Country-less virtual events appear on Spain's search pages from abroad.
  const country = address.addressCountry || site.country || (online && item.organizer?.address?.addressCountry);
  if (country ? !inSpain(country.name ?? country) : !(online && spanishClock(zone))) return null;
  // An event in Spain on London's or UTC's clock: the organiser left the zone
  // unset, and nothing says whether the hour is the local one. Keep the day.
  const noon = `${(extra.start_date ?? item.startDate ?? "").slice(0, 10)}T12:00`;
  const clock = online || !zone || spanishClock(zone) || noon.length < 16 || timed(noon.slice(0, 10), null, "12:00", zone) === localIso(noon);
  const at = (date, day, time) => clock ? timed(date, day, time, zone) : day ?? date?.slice(0, 10);
  const offer = [item.offers].flat().find(Boolean);
  const price = offer?.lowPrice ?? offer?.price;
  const low = price != null && String(price).trim() ? Number(price) : NaN;
  const title = item.name ?? extra.name;
  const description = item.description || extra.summary;
  return {
    source: "eventbrite", source_id: eventId(item.url), title, url: item.url.split("?")[0],
    start: at(item.startDate, extra.start_date, extra.start_time),
    end: extra.hide_end_date ? null : at(item.endDate, extra.end_date, extra.end_time) ?? null,
    city: address.addressLocality ?? site.city ?? null, region_hint: address.addressRegion ?? site.region ?? null,
    venue: item.location?.name ?? extra.primary_venue?.name ?? null,
    address: [address.streetAddress, address.postalCode, address.addressLocality].filter(Boolean).join(", ") || site.localized_address_display || null,
    lat: Number(geo.latitude ?? site.latitude) || null, lon: Number(geo.longitude ?? site.longitude) || null,
    online, organizer: item.organizer?.name ?? null, description: description === title ? null : description ?? null,
    free: Number.isFinite(low) ? low === 0 : null, price_min: Number.isFinite(low) && low > 0 ? low : null,
    currency: Number.isFinite(low) && low > 0 ? offer.priceCurrency ?? "EUR" : null, registration: null, trusted: false,
  };
}

function listings(html) {
  const lists = jsonLd(html).filter((d) => d["@type"] === "ItemList" && Array.isArray(d.itemListElement));
  const search = searchData(html);
  if (!lists.length && !Array.isArray(search?.results)) throw new Error("eventbrite: missing results");
  // The lists can have a different order. Join by event ID, never by position.
  const items = lists.flatMap((list) => list.itemListElement).map((entry) => entry?.item ?? entry)
    .filter((item) => typeof item?.url === "string");
  const listed = new Set(items.map((item) => eventId(item.url))), details = new Map();
  for (const row of Array.isArray(search?.results) ? search.results : []) {
    const id = typeof row?.url === "string" ? eventId(row.url) : String(row?.eventbrite_event_id ?? row?.id);
    details.set(id, row);
    if (!listed.has(id) && typeof row?.url === "string") items.push({ url: row.url });
  }
  const events = items.map((item) => record(item, details.get(eventId(item.url)))).map(publicSchedule).filter(Boolean);
  const { page_number, page_count } = search?.pagination ?? {};
  const more = Number.isInteger(page_number) && Number.isInteger(page_count) ? page_number < page_count : items.length >= 15;
  return { events, more };
}

export const parse = (html) => listings(html).events;

export async function crawl(http, now = new Date()) {
  const terms = searches(now), next = new Set();
  // Give every location a first page before spending any budget on seconds.
  const tasks = [1,2].flatMap(page => terms.map(search => ({ page, search })));
  return collect("eventbrite", tasks, async ({ page, search }, add) => {
    if (page === 2 && !next.has(search)) return;
    const { events, more } = listings(await http.text(`https://www.eventbrite.es/d/${search}/?page=${page}`));
    if (more) next.add(search);
    add(events);
  });
}
