// Search on the public index, shared by the HTTP and stdio MCP servers.
// Evaluate dates when the person asks, even on a delayed or cached index.
import { creditsOf } from "./_credits.js";
import { reviewedPage } from "./_sarao.js";
import { KEYWORD_FORMS, KEYWORD_WORDS, QUERY_KEYWORD, plainWords, words } from "./_classify.js";
import { LANGUAGES, languageNamed } from "./_details.js";
import { REGIONS, SIZES, TOPIC_NAMES, TYPE_NAMES, canonicalCity as cityName, dayOf, norm } from "./_events.js";
import { distanceKm } from "./_municipalities.js";
import { cityShown, hasSome, holds, isIn, mentioned, namesakes, nearestFirst, nearestTo, placeName, resolve, townNamed, townsOf, wellKnown } from "./_places.js";

export const SITE = "https://spaintechevents.com";
// Claude draws no cards for an answer over some 150,000 letters, and fifty whole events reach 160,000:
// https://claude.com/docs/connectors/building/mcp-apps/troubleshooting
export const EVENT_DEFAULT = 20, EVENT_MAX = 50, FULL_EVENT_MAX = 40;
export const EVENT_ID = /^[0-9a-f]{10}$/;
export const CFP_FILTERS = ["open", "upcoming", "listed"];
export const GROUP_FORMATS = ["in-person", "online", "hybrid", "unknown"];

// A caller's mistake, answered as a tool error. `kind` is for PostHog only:
// validation, not_found, upstream (the event's site failed) or rate_limited.
// `details` go back with it as data: the places a name may have meant.
export class QueryError extends Error {
  constructor(message, kind = "validation", details) { super(message); this.kind = kind; this.details = details; }
}
export const blank = (v) => v === undefined || v === null || String(v).trim() === "";
export const listed = (v, valid, name) => {
  const value = String(v).trim().toLowerCase();
  if (!valid.includes(value)) throw new QueryError(`${name} must be one of ${valid.join(", ")}`);
  return value;
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const STOPWORDS = new Set(["a", "an", "and", "the", "of", "in", "on", "for", "to", "de", "del", "la", "el", "los", "las",
  "en", "y", "o", "para", "con", "un", "una", "events", "event", "eventos", "evento", "tech", "about", "sobre", "cerca", "near"]);
// Ways people name the same thing in a query, beyond _classify.js KEYWORDS.
const SYNONYMS = [
  ["ai", "ia", "artificial intelligence", "inteligencia artificial", "genai", "gen ai"],
  ["hackathon", "hackathons", "hackaton", "hackatones", "hackathones"], ["tedx", "ted x"],
  ["workshop", "workshops", "taller", "talleres"], ["curso", "cursos", "course", "courses", "formacion", "training"], ["talk", "talks", "charla", "charlas", "ponencia", "ponencias"],
  ["conference", "conferences", "conferencia", "conferencias", "congreso", "congresos", "summit", "conf"],
  ["meetup", "meetups", "quedada", "quedadas", "encuentro", "encuentros"],
  ["gdg", "google developer group", "google developer groups"],
  ["security", "seguridad", "ciberseguridad", "cybersecurity"], ["data", "datos"], ["startup", "startups", "emprendimiento"],
  ["developer", "desarrollador", "developers", "dev"], ["women", "mujeres"], ["agents", "agentes", "agent", "agente"],
  ["k8s", "kubernetes"], ["frontend", "front end"], ["backend", "back end"],
  ["competition", "competicion", "competiciones", "concurso", "concursos"], ["olimpiada", "olimpiadas", "olympiad"],
  ["robotics", "robotica", "robots"], ["mwc", "mobile world congress"], ["fll", "first lego league"],
  ["ggj", "global game jam", "globalgamejam"], ["videojuego", "videojuegos", "gamedev", "game dev"],
  ["programacion", "programming", "coding"], ["ia generativa", "generative ai"],
];
const SYNONYM_OF = new Map(SYNONYMS.flatMap((group) => group.map((w) => [w, group])));
const PHRASES = new Set([...SYNONYMS.flat(), ...QUERY_KEYWORD.keys()].filter((w) => w.includes(" ")));
const PHRASE_WORDS = Math.max(2, KEYWORD_WORDS);
const keywordOf = (term) => QUERY_KEYWORD.get(term) ??
  (SYNONYM_OF.get(term) ?? []).map((w) => QUERY_KEYWORD.get(w)).find(Boolean) ?? null;
const escapeRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole words only, a plural allowed.
const termPattern = (alternatives) => new RegExp(`(?:^| )(?:${alternatives.map(escapeRe).join("|")})(?:s|es)?(?= |$)`);

/** The terms of a query, each with the ways a text may say it, the keyword it names and, with an index, the place. */
export function queryTerms(query, index) {
  const tokens = words(query).split(" ").filter(Boolean);
  // "San Cugat" and "Bilbao, Spain" are one place, and not every text with "san" or "spain".
  const whole = index && tokens.length > 1 && !PHRASES.has(tokens.join(" ")) ? resolve(query, { index, exact: true }).place : null;
  if (whole && whole.kind !== "country") return [placeTerm(tokens.join(" "), whole)];
  const terms = [], placeAt = (phrase) => (index ? mentioned(phrase, index) : null);
  for (let i = 0; i < tokens.length; i++) {
    let term = tokens[i], place = null;
    for (let n = Math.min(index ? 6 : PHRASE_WORDS, tokens.length - i); n > 1; n--) {
      const phrase = tokens.slice(i, i + n).join(" ");
      if (PHRASES.has(phrase) || (place = placeAt(phrase))) { term = phrase; i += n - 1; break; }
    }
    if (STOPWORDS.has(term) || terms.some((t) => t.term === term)) continue;
    const keyword = keywordOf(term);
    place ??= keyword || SYNONYM_OF.has(term) ? null : placeAt(term);
    if (place) { terms.push(placeTerm(term, place)); continue; }
    const alternatives = [...new Set([...(SYNONYM_OF.get(term) ?? [term]), ...(keyword ? KEYWORD_FORMS.get(keyword) : [])])];
    terms.push({ term, keyword, pattern: termPattern(alternatives) });
  }
  return terms;
}
// Any name of a place finds what is there and what mentions it by the name of this site.
const placeTerm = (term, place, corrected) => ({ term, keyword: null, place, corrected, isIn: isIn(place), pattern: termPattern([...new Set([term, words(place.name)])]) });

// How well a record answers a term: its title, its facts or being in that place, then its text.
function pointsOf(record, { term, keyword, pattern, isIn: near }) {
  const text = searchText(record);
  // "English" finds what is held in English, not what is only described in it.
  const spoken = record.language_basis === "stated" && languageNamed(term);
  return pattern.test(text.title) ? 3 : pattern.test(text.details) || near?.(record) ? 2 :
    pattern.test(text.body) || (keyword && record.keywords?.includes(keyword)) || (spoken && record.languages.includes(spoken)) ? 1 : 0;
}

/** The terms again, with the words that no record has read as places: "Bilvao", "Zgz". `place` is what the whole query names. */
function withPlaces(index, query, terms) {
  const records = [...index.events, ...(index.communities ?? [])];
  const missing = terms.filter((t) => !t.place && !t.keyword && !records.some((r) => pointsOf(r, t)));
  const read = (text, term) => {
    const { place, corrected } = resolve(text, { index });
    return place && place.kind !== "country" && (hasSome(place, index) || (!corrected && wellKnown(place, text))) ? placeTerm(term, place, corrected) : null;
  };
  const whole = missing.length && missing.length === terms.length ? read(query, words(query)) : null;
  const found = whole ? [whole] : terms.map((t) => (missing.includes(t) && read(t.term, t.term)) || t);
  return { terms: found, place: found.length === 1 ? found[0].place : null };
}

// What a result shows of an event: everything it has, nothing empty.
export const shown = (e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)));

export function eventId(value) {
  const id = String(value ?? "").trim().toLowerCase();
  if (!EVENT_ID.test(id)) throw new QueryError("id must be an event id from find_events");
  return id;
}

export const matchesId = (event, id) => event.id === id || event.also_ids?.includes(id);

function flag(value, name) {
  if (blank(value)) return null;
  if (/^(true|1|yes|si|sí)$/.test(norm(value))) return true;
  if (/^(false|0|no)$/.test(norm(value))) return false;
  throw new QueryError(name + " must be true or false");
}

// "detail" is how agents ask for the full view of one event, and "compact" for the summary.
const viewOf = (view) => (/^detail(s|ed)?$/.test(norm(view)) ? "full" : norm(view) === "compact" ? "summary" : view);
// From here on, somebody is reading the whole index page by page.
const DEEP_OFFSET = 200;
function page(args, most) {
  const offset = blank(args.offset) ? 0 : Number(args.offset);
  const limit = blank(args.limit) ? EVENT_DEFAULT : Number(args.limit);
  if (!Number.isSafeInteger(offset) || offset < 0) throw new QueryError("offset must be a non-negative integer");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new QueryError("limit must be a positive integer");
  return { offset, limit: Math.min(most, limit) };
}

export const validDay = (s) => typeof s === "string" && DAY.test(s) && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;

// A date without a time includes that entire day. An end timestamp is exact.
// An event whose start is known but whose end is missing stays until midnight.
export const clock = (now = new Date()) => ({ now, today: dayOf(now.toISOString()) });
export function endDay(e) {
  if (!e.end?.includes("T")) return e.end ?? e.date;
  // An event ending at midnight does not overlap the following day.
  const end = Date.parse(e.end);
  return Number.isFinite(end) ? dayOf(new Date(end - 1).toISOString()) : e.date;
}
export function isUpcoming(e, { now, today } = clock()) {
  return e.end?.includes("T") ? Date.parse(e.end) > now : (e.end ?? e.date) >= today;
}

function reached(value, time, end = false) {
  if (validDay(value)) return end ? value < time.today : value <= time.today;
  if (typeof value !== "string" || value[10] !== "T" || !validDay(value.slice(0, 10))) return null;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? stamp <= time.now : null;
}

// A link alone says nothing about whether the organisers still take proposals.
function cfpStatus(e, time) {
  if (!e.cfp_url) return null;
  const ended = reached(e.cfp_end, time, true);
  if (ended || !isUpcoming(e, time)) return "closed";
  const started = e.cfp_start ? reached(e.cfp_start, time) : true;
  if (started === false) return "upcoming";
  return ended === null || started === null ? "unknown" : "open";
}

// Timed deadlines on the same local day close before an all-day deadline.
function byDeadline(a, b) {
  if (a === b) return 0;
  const day = dayOf(a).localeCompare(dayOf(b));
  if (day) return day;
  if (DAY.test(a)) return 1;
  if (DAY.test(b)) return -1;
  return Date.parse(a) - Date.parse(b);
}

const MONTH_ONLY = "The organiser has announced only the month. date, start and end span all of it: name the month, never a day.";
/** The page of an event, which scripts/site.mjs builds in both languages. */
export const eventPaths = (id) => ({ es: `/evento/${id}/`, en: `/en/event/${id}/` });
export function eventPage(index, e, time) {
  if (e.source !== "sarao" || !index.sources?.sarao?.page_ids) return null;
  const page = reviewedPage(e, index.sources?.sarao, dayOf(index.generated_at));
  return page && isUpcoming(e, time) && isUpcoming(page, time) ? page : null;
}
const eventUrl = (index, e, time) => SITE + (eventPage(index, e, time) ? eventPaths(e.id).es : "/?event=" + encodeURIComponent(e.id));
const communityUrl = (id) => SITE + "/?community=" + encodeURIComponent(id);
function staleListing(index, e) {
  if (e.venue_last_seen || index.sources?.[e.via ?? e.source]?.stale) return true;
  // An individual event can be carried forward during a partial source read.
  if (e.last_seen && Number.isFinite(Date.parse(index.generated_at)) && e.last_seen < dayOf(index.generated_at)) return true;
  return null;
}
// Luma and TEDx give UTC, and agents read "18:00:00Z" out as six in the evening.
const localTime = (iso, region) => {
  if (!/T.*Z$/.test(iso ?? "")) return iso;
  const at = new Date(iso), timeZone = region === "CN" ? "Atlantic/Canary" : "Europe/Madrid";
  const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName").value;
  return new Intl.DateTimeFormat("sv", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(at).replace(" ", "T") + (zone.slice(3) || "+00:00");
};
export function eventDetails(index, e, time = clock()) {
  const { page_read, price_read, ...rest } = e; // when we read its page: for the crawl, not for people
  return shown({ ...rest, start: localTime(e.start, e.region), end: localTime(e.end, e.region), web_url: eventUrl(index, e, time), community_url: e.community_id ? communityUrl(e.community_id) : null,
    date_note: e.date_precision === "month" ? MONTH_ONLY : null, registration: registrationOf(e), cfp_status: cfpStatus(e, time), credits: creditsOf(e), source_stale: staleListing(index, e) });
}

export function freshness(index, time = clock()) {
  const stale = !(Date.parse(index.generated_at) >= time.now.getTime() - 48 * 3600_000);
  return { generated_at: index.generated_at, today: time.today, stale,
    ...(stale ? { warning: "This index may be out of date. Confirm dates and availability on the organiser's page." } : {}) };
}

const cityKey = (s) => plainWords(cityName(s));
// A group may have local chapters. Count each group once per city or region.
const citiesOf = (r) => r.cities?.length ? r.cities : r.city ? [r.city] : [];
const regionsOf = (r) => r.regions?.length ? r.regions : r.region ? [r.region] : [];

const DOUBTS = {
  ambiguous: (names) => `That can be several places: ${names}. Ask the person which one and search with the name as written here.`,
  unknown: (names) => names ? `Unknown place. The closest names are ${names}. Ask the person if it is one of them.`
    : "Unknown place. Call list_filters for the regions and cities in the index.",
  abroad: () => "That place is not in Spain, and this index only has events in Spain.",
};
/** The place an argument names, read by api/_places.js. */
function placeIn(index, args, field, held) {
  if (blank(args[field])) return null;
  const { place, corrected, options, reason } = resolve(args[field], { field, index, held });
  if (place) return { field, typed: String(args[field]).trim(), place, corrected };
  const names = options.map(placeName);
  throw new QueryError(DOUBTS[reason](names.join(", ")), "not_found", { reason, places: names });
}
const EXPECTED = { city: ["town", "locality"], region: ["region", "country"], province: ["province"] };
// A place by its own name needs no word, nor does "Cataluña" for Catalunya. The rest does: Bilvao, Bilbo, AN, a region in `city`.
function worthSaying({ field, typed, place, corrected }) {
  const expected = EXPECTED[field]?.includes(place.kind);
  if (corrected || (field === "city" && !expected)) return true;
  return plainWords(typed) !== plainWords(place.name) && !(field !== "city" && expected && typed.length > 3);
}
// "ia Bilvao" is "ia Bilbao". Letter by letter without accents, so that the rest of the query stays as it was written.
function rewritten(query, reads) {
  const plain = (s) => Array.from(s, (c) => c.normalize("NFD")[0]).join("").toLowerCase();
  return reads.reduce((text, { typed, place }) => {
    const at = plain(text).indexOf(typed);
    return at < 0 ? place.name : text.slice(0, at) + place.name + text.slice(at + typed.length);
  }, query);
}
/** What the person wrote and the place it was taken for. Of a query, also the whole of it with the place's name. */
function understood(query, terms, fields) {
  const inQuery = terms.filter((t) => t.place).map((t) => ({ field: "query", typed: t.term, ...t })).filter(worthSaying);
  return [...inQuery, ...fields.filter((read) => read && worthSaying(read))].map(({ field, typed, place, corrected }) => ({ field, typed, place: place.name, kind: place.kind,
    ...(place.kind === "town" && place.province && { province: place.province }), ...(corrected && { corrected }), ...(field === "query" && { query: rewritten(query.trim(), inQuery) }) }));
}

// For a multi-site event, evaluate province and distance at the same venue.
// The user's location is a town name, never a personal street address.
function nearby(index, args, city, province) {
  const radius = blank(args.radius_km) ? null : Number(String(args.radius_km).replace(",","."));
  if (radius === null && !province) return null;
  let origin;
  if (radius !== null) {
    if (!Number.isFinite(radius) || radius <= 0) throw new QueryError("radius_km must be a positive distance in km");
    if (!city) throw new QueryError("Set city to a Spanish municipality or its five-digit INE code with radius_km");
    if (flag(args.online, "online") || norm(args.format) === "online") throw new QueryError("A radius requires physical locations");
    const matches = ["town", "locality"].includes(city.place.kind) ? townsOf(city.place) : [];
    if (!matches.length) throw new QueryError("A radius needs a town as its centre. Use a Spanish town name or its five-digit INE code.");
    if (matches.length > 1) throw new QueryError("Ambiguous city. Use its INE code: " +
      matches.map(t => t.name + " (" + t.province + ", " + t.code + ")").join(", "));
    origin = matches[0];
  }
  const cache = new Map(), wanted = city?.place;
  function closest(record) {
    if (!cache.has(record)) {
      let nearest = null;
      if (!record.online && record.format !== "online") for (const city of citiesOf(record)) {
        const town = townNamed(city, record.region);
        if (!town || (province && !holds(province.place, town))) continue;
        if (!origin && wanted && wanted.kind !== "country" && !holds(wanted, town, city)) continue;
        const distance = origin && distanceKm(origin, town);
        if (origin && distance > radius) continue;
        if (!nearest || distance < nearest.distance) nearest = {city, province:town.province, distance};
      }
      cache.set(record,nearest);
    }
    return cache.get(record);
  }
  return {
    filter: [origin ? "radius_km" : "province", true, record => !!closest(record)],
    explain(record) {
      const location = closest(record);
      return location ? { province:location.province, ...(origin && { nearest_city:location.city,
        distance_km: Math.round(location.distance * 10) / 10 }) } : {};
    },
    context:origin ? { center:origin.name, province:origin.province, radius_km:radius,
      basis:"Approximate straight-line distances between municipal centroids. Not travel distances." } : null,
  };
}

// Cache only the index text, never search terms supplied by visitors.
const TEXT = new WeakMap();
function searchText(record) {
  if (!TEXT.has(record)) TEXT.set(record, {
    title: words(record.title ?? record.name).replace(/\btedx([a-z0-9]+)/g, "$& tedx $1"),
    details: words([record.organizer, record.community, record.type, ...citiesOf(record), record.venue,
      ...citiesOf(record).map(city => townNamed(city,record.region)?.province),
      ...regionsOf(record).map((code) => REGIONS[code]), ...(record.tags ?? [])].join(" ")),
    body: words([record.description, ...(record.keywords ?? []), ...(record.topics ?? []),
      record.source, ...(record.also_sources ?? [])].join(" ")),
  });
  return TEXT.get(record);
}

function searchFilters(index, args, includeOnline = true) {
  if (!blank(args.query) && (typeof args.query !== "string" || args.query.length > 256))
    throw new QueryError("query must be text of at most 256 characters");
  const { terms, place: queried } = withPlaces(index, args.query, queryTerms(args.query, index));
  const all = !blank(args.match) && listed(args.match, ["all", "any"], "match") === "all";
  const topic = blank(args.topic) ? null : listed(args.topic, TOPIC_NAMES, "topic");
  const province = placeIn(index, args, "province"), region = placeIn(index, args, "region"), city = placeIn(index, args, "city", province?.place);
  const area = nearby(index, args, city, province);
  const test = (read) => read && read.place.kind !== "country" ? isIn(read.place) : null;
  const inRegion = test(region), inCity = area?.context ? null : test(city);
  // One score per record even if no_match counts several variants. Most
  // terms first, with title matches ahead of incidental mentions on a tie.
  const scores = new Map();
  function score(record) {
    if (!scores.has(record)) {
      const matched = [];
      let weight = 0;
      for (const term of terms) {
        const points = pointsOf(record, term);
        if (points) { matched.push(term.term); weight += points; }
      }
      scores.set(record, { matched, weight });
    }
    return scores.get(record);
  }
  return {
    filters: [
      ["query", terms.length, (r) => score(r).matched.length >= (all ? terms.length : 1)],
      ["topic", topic, (r) => r.topics?.includes(topic)],
      ["region", inRegion, (r) => (!r.online || includeOnline) && inRegion(r)],
      ["city", inCity, (r) => (!r.online || includeOnline) && inCity(r)],
      ...(area ? [area.filter] : []),
    ],
    // `between` decides among records that match as many terms.
    compare: (a, b, between = 0) => (terms.length && score(b).matched.length - score(a).matched.length) || between ||
      (terms.length && score(b).weight - score(a).weight),
    explain: (r) => ({ ...(terms.length && { matched_terms: score(r).matched }), ...area?.explain(r) }),
    area:area?.context,
    understood: understood(args.query, terms, [city, province, region]),
    where: [city, province, region].find((read) => test(read))?.place ?? queried, queried,
  };
}

// Never erase occurrences from the index. Group only after filters, before
// pagination, so excluding the first date promotes the next eligible one.
function seriesKey(event) {
  const host = event.community_id || norm(event.organizer);
  if (!host) return event.id;
  // One listing gives the venue's name and another adds its street.
  return JSON.stringify([host, norm(event.title), event.type, event.online, event.region,
    citiesOf(event).map(cityKey).sort(), norm(event.venue).split(",")[0].trim()]);
}

function representatives(rows) {
  const groups = new Map();
  for (const event of rows) {
    const key = seriesKey(event);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(event);
  }
  const series = new Map();
  for (const group of groups.values()) {
    group.sort(byDate);
    series.set(group[0], group);
  }
  return series;
}

// Offline coverage reports can inspect all results. Tool arguments can
// never lift the MCP response cap.
function results(index, time, args, name, records, filters, compare, format, all, { area, understood, where, queried }) {
  const { offset, limit } = all ? { offset: 0, limit: records.length } : page(args, name === "events" && norm(viewOf(args.view)) !== "summary" ? FULL_EVENT_MAX : EVENT_MAX);
  const active = filters.filter(([, set]) => set);
  const passing = (...skip) => records.filter((r) => active.every(([key, , test]) => skip.includes(key) || test(r)));
  const matches = passing();
  // One card per recurring event, or the weekly ones hide the rest. A group's own agenda and the reports have every date.
  const series = !blank(args.series) ? listed(args.series, ["all","next"], "series") : all || !blank(args.community_id) ? "all" : "next";
  const grouped = name === "events" && series === "next";
  const dated = grouped ? representatives(matches) : null;
  const once = (rows) => (grouped ? [...representatives(rows).keys()] : rows);
  const found = (dated ? [...dated.keys()] : matches).sort(compare);
  const items = found.slice(offset, offset + limit).map(record => {
    const item = format(record);
    const dates = dated?.get(record);
    if (dates?.length > 1) item.series = { matching_dates:dates.length,
      following:dates.slice(1,4).map(e => ({id:e.id, start:e.start})) };
    return item;
  });
  const out = { ...freshness(index, time), ...(understood.length && { understood }), total: found.length, offset, returned: items.length, [name]: items };
  if (grouped) out.total_occurrences = matches.length;
  // Neither free nor paid: they meet the rest of the search, and only the organiser knows.
  if (active.some(([key]) => key === "free")) out.price_not_published = once(passing("free").filter((e) => e.free == null && e.price_min == null)).length;
  if (area) out.area = area;
  if (offset + limit < found.length) out.next_offset = offset + limit;
  if (!all && offset >= DEEP_OFFSET) out.whole_index = `${SITE}/api/v1/events.json has every event and group in one file, renewed each day.`;
  if (!found.length) {
    const optional = active.filter(([key]) => !["dates", "exclude", "id"].includes(key));
    const without = Object.fromEntries(optional.map(([key]) => [key, once(passing(key)).length]));
    out.no_match = { note: "No exact matches. Each count in without drops just that filter.", without };
    // A place with nothing is still a place: say which, and where the nearest ones are.
    if (where) {
      const nearest = nearestTo(where, once(passing("city", "province", "region", "radius_km", ...(where === queried ? ["query"] : []))).filter((r) => !r.online && r.format !== "online"), name);
      const also = namesakes(where).map(placeName);
      Object.assign(out.no_match, { place: placeName(where) }, nearest.length && { nearest }, also.length && { did_you_mean: also });
    }
    // Never suggest something past, already seen, too expensive, or unrelated.
    // Keep an explicit community, topic, type, keyword and CFP requirement.
    const relax = ["min_size", "new_since", "city", "region"].find((key) => without[key]);
    if (relax && active.some(([key]) => ["query", "topic", "type", "community_id", "cfp"].includes(key))) {
      out.no_match.relaxed_filter = relax;
      const near = where && ["city", "region"].includes(relax) ? nearestFirst(where) : null;
      if (near) out.no_match.nearest_first = true;
      out.no_match.suggestions = once(passing(relax)).sort((a, b) => near?.(a, b) || compare(a, b)).slice(0, Math.min(3, limit)).map(format);
    }
  }
  return out;
}

const byDate = (a, b) => a.date.localeCompare(b.date) || Date.parse(a.start) - Date.parse(b.start);
const RESTRICTED = new Set(["full", "closed", "waitlist", "sold_out", "cancelled", "canceled", "not_open_yet",
  "invite_only", "members_only", "restricted"]);

export function findEvents(index, args = {}, env = {}) {
  const time = clock(env.now);
  const online = flag(args.online, "online"), free = flag(args.free, "free"), open = flag(args.open, "open");
  const { filters, compare, explain, ...places } = searchFilters(index, args, online === true);
  const pick = (name, valid) => blank(args[name]) ? null : listed(args[name], valid, name);
  const id = blank(args.id) ? null : eventId(args.id);
  const community = blank(args.community_id) ? null : String(args.community_id).trim();
  const source = norm(args.source), registration = norm(args.registration);
  const type = pick("type", TYPE_NAMES), minSize = pick("min_size", SIZES), cfp = pick("cfp", CFP_FILTERS);
  const language = blank(args.event_language) ? null : languageNamed(args.event_language);
  if (!blank(args.event_language) && !language) throw new QueryError("event_language must be one of " + LANGUAGES.join(", "));
  const summary = !blank(args.view) && listed(viewOf(args.view), ["full","summary"], "view") === "summary";
  const format = (e) => {
    const item = eventDetails(index,e,time);
    if (!summary) return {...item, ...explain(e)};
    const { id, title, type, borderline, languages, level, signup_until, date, start, end, date_precision, date_note, city, cities, region, regions, online, organizer, community_id, free,
      price_min, currency, registration, spots_left, url, register_url, cfp_status, cfp_url, cfp_end, source, credits, source_stale } = item;
    return shown({id, title, type, borderline, languages, level, signup_until, date, start, end, date_precision, date_note, city, cities, region, regions, online, organizer, community_id, free,
      price_min, currency, registration, spots_left, url, ...(register_url !== url && {register_url}),
      cfp_status, cfp_url, cfp_end, source, credits, source_stale, ...explain(e)});
  };
  // What may not be about technology goes after what is, except in a group's own agenda.
  const doubt = (a, b) => community ? 0 : Number(Boolean(a.borderline)) - Number(Boolean(b.borderline));
  for (const name of ["from", "to", "new_since"])
    if (!blank(args[name]) && !validDay(args[name])) throw new QueryError(name + " must be a calendar date in YYYY-MM-DD");
  const from = blank(args.from) ? time.today : args.from;
  if (!blank(args.to) && args.to < from) throw new QueryError("to must be on or after from (today by default)");
  const maxPrice = blank(args.max_price) ? null : Number(String(args.max_price).replace(",", "."));
  if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0))
    throw new QueryError("max_price must be a non-negative number of euros");
  if (args.exclude != null && (!Array.isArray(args.exclude) || args.exclude.length > 5000 ||
      args.exclude.some((v) => typeof v !== "string"))) throw new QueryError("exclude must be an array of up to 5000 event ids");
  const excluded = new Set((args.exclude ?? []).map(norm));
  return results(index, time, args, "events", index.events, [
    ["dates", true, (e) => (from === time.today ? isUpcoming(e, time) : endDay(e) >= from) &&
      (blank(args.to) || e.date <= args.to)],
    ["exclude", excluded.size, (e) => !excluded.has(e.id) && !e.also_ids?.some(key => excluded.has(key))],
    ["id", id, (e) => matchesId(e,id)],
    ["community_id", community, (e) => e.community_id === community],
    ["source", source, (e) => e.source === source || e.via === source || e.also_sources?.includes(source)],
    ["type", type, (e) => e.type === type],
    ["event_language", language, (e) => e.languages?.includes(language)],
    ["cfp", cfp, (e) => cfp === "listed" ? Boolean(e.cfp_url) : cfpStatus(e, time) === cfp],
    ["online", online !== null, (e) => e.online === online],
    ["free", free !== null, (e) => e.free === free],
    ["max_price", maxPrice !== null, (e) => e.price_min == null || e.free === true ||
      (e.currency === "EUR" && e.price_min <= maxPrice)],
    ["registration", registration, (e) => (registrationOf(e) ?? "unknown") === registration],
    ["open", open, (e) => !RESTRICTED.has(e.registration) && e.spots_left !== 0 && !(e.signup_until < time.today)],
    ["min_size", minSize, (e) => e.size && SIZES.indexOf(e.size) >= SIZES.indexOf(minSize)],
    ["new_since", !blank(args.new_since), (e) => (e.first_seen ?? "") >= args.new_since],
    ...filters,
  ], (a, b) => (cfp === "open" && byDeadline(a.cfp_end, b.cfp_end)) ||
    compare(a, b, doubt(a, b)) || byDate(a, b),
  format, env.all, places);
}

// Join by the index's stable identifier. Similar names in different cities
// are not grounds for assuming two communities are the same.
export function findCommunities(index, args = {}, env = {}) {
  const time = clock(env.now);
  const { filters, compare, explain, ...places } = searchFilters(index, args);
  const id = blank(args.id) ? null : String(args.id).trim();
  const hasEvents = flag(args.has_events, "has_events");
  const network = norm(args.network), type = norm(args.type);
  const format = blank(args.format) ? null : listed(args.format, GROUP_FORMATS, "format");
  const byGroup = new Map();
  for (const event of index.events) {
    if (!event.community_id || !isUpcoming(event, time)) continue;
    const group = byGroup.get(event.community_id) ?? { count: 0, next: event };
    group.count++;
    if (byDate(event, group.next) < 0) group.next = event;
    byGroup.set(event.community_id, group);
  }
  // The ones that are going first: with an event ahead, the soonest first; then the ones that met in the last year, the latest first; then
  // the ones nobody knows about, and at the end the ones that have been quiet for longer.
  const yearAgo = `${Number(time.today.slice(0, 4)) - 1}${time.today.slice(4)}`;
  const life = (c) => (byGroup.has(c.id) ? 0 : !c.last_event ? 2 : c.last_event >= yearAgo ? 1 : 3);
  const out = results(index, time, args, "communities", index.communities ?? [], [
    ["id", id, (c) => c.id === id],
    ["has_events", hasEvents !== null, (c) => byGroup.has(c.id) === hasEvents],
    ["network", network, (c) => Object.hasOwn(c.socials ?? {}, network)],
    ["format", format, (c) => c.format === format],
    ["type", type, (c) => c.type === type || (type === "meetup" && c.type === "tech-meetup")],
    ...filters,
  ], (a, b) => compare(a, b) || life(a) - life(b) ||
    (byGroup.has(a.id) ? byDate(byGroup.get(a.id).next, byGroup.get(b.id).next) : (b.last_event ?? "").localeCompare(a.last_event ?? "")) || a.name.localeCompare(b.name, "es"),
  (c) => {
    const group = byGroup.get(c.id), e = group?.next;
    return { ...shown(c), ...explain(c), web_url: communityUrl(c.id), upcoming_count: group?.count ?? 0,
      next_event: e ? shown({ id: e.id, title: e.title, date: e.date, start: e.start, city: e.city, cities: e.cities, online: e.online,
        source: e.source, credits: creditsOf(e), url: e.url, register_url: e.register_url, web_url: eventUrl(index, e, time),
        source_stale: staleListing(index, e) }) : null };
  }, env.all, places);
  if (index.directory?.stale) {
    out.stale = true;
    out.warning = "The community directory could not be refreshed. Confirm links with the organiser.";
  }
  if (!index.communities) out.warning = "This version of the index has no community directory. Search organisers with find_events.";
  return out;
}

const registrationOf = (e) => e.spots_left === 0 && (!e.registration || e.registration === "open")
  ? "full" : e.registration;

function count(values) {
  const counts = new Map();
  for (const v of values) if (v != null) counts.set(v, (counts.get(v) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([, a], [, b]) => b - a));
}

export function listFilters(index, env = {}) {
  const time = clock(env.now);
  const events = index.events.filter((e) => isUpcoming(e, time));
  const local = events.filter((e) => !e.online);
  const groups = index.communities ?? [];
  const active = new Set(events.map((e) => e.community_id).filter(Boolean));
  return {
    ...freshness(index, time), total: events.length, distinct_series:representatives(events).size,
    types: count(events.map((e) => e.type)), topics: count(events.flatMap((e) => e.topics ?? [])),
    keywords: Object.fromEntries(Object.entries(count(events.flatMap((e) => e.keywords ?? []))).slice(0, 60)),
    languages: count(events.flatMap((e) => e.languages ?? [])),
    regions: Object.fromEntries(Object.entries(count(local.map((e) => e.region))).map(([code, n]) => [code, { name: REGIONS[code], events: n }])),
    cities: count(local.flatMap((e) => [...new Set(citiesOf(e).map(city => cityShown(city,e.region)))])), online: events.filter((e) => e.online).length,
    provinces: count(local.flatMap(e => [...new Set(citiesOf(e).map(city => townNamed(city,e.region)?.province))])),
    sizes: { ...count(events.map((e) => e.size)), unknown: events.filter((e) => !e.size).length,
      meaning: "small under 50 people, medium 50-199, large 200-999, xl 1,000-9,999, massive 10,000 or more" },
    free: events.filter((e) => e.free === true).length, priced: events.filter((e) => e.price_min != null).length,
    registration: count(events.map((e) => registrationOf(e) ?? "unknown")),
    cfp: { open: 0, upcoming: 0, closed: 0, unknown: 0, ...count(events.map((e) => cfpStatus(e, time))) },
    communities: { total: groups.length, stale: Boolean(index.directory?.stale), with_events: groups.filter((c) => active.has(c.id)).length,
      types: count(groups.map((c) => c.type)), formats: count(groups.map((c) => c.format)),
      networks: count(groups.flatMap((c) => Object.keys(c.socials ?? {}))),
      topics: count(groups.flatMap((c) => c.topics ?? [])), regions: count(groups.flatMap(regionsOf)),
      provinces: count(groups.filter(c => c.format !== "online").flatMap(c =>
        [...new Set(citiesOf(c).map(city => townNamed(city,c.region)?.province))])),
      cities: count(groups.flatMap((c) => [...new Set(citiesOf(c).map(city => cityShown(city,c.region)))])) },
    sources: index.sources,
  };
}
