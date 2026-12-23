// Search on the public index, shared by the HTTP and stdio MCP servers.
// Evaluate dates when the person asks, even on a delayed or cached index.
import { creditsOf } from "./_credits.js";
import { KEYWORD_FORMS, KEYWORD_WORDS, QUERY_KEYWORD, plainWords, words } from "./_classify.js";
import { REGIONS, SIZES, TOPIC_NAMES, TYPE_NAMES, canonicalCity as cityName, dayOf, norm, regionNamed, regionOf } from "./_events.js";
import { LANGUAGES, LEVELS, languageNamed } from "./_details.js";
import { distanceKm, municipality, municipalitiesNamed, provinceOf } from "./_municipalities.js";

export const SITE = "https://spaintechevents.com";
export const EVENT_DEFAULT = 20, EVENT_MAX = 50;
export const EVENT_ID = /^[0-9a-f]{10}$/;
export const CFP_FILTERS = ["open", "upcoming", "listed"];
export const GROUP_FORMATS = ["in-person", "online", "hybrid", "unknown"];

// A caller's mistake, answered as a tool error. `kind` is for PostHog only:
// validation, not_found, upstream (the event's site failed) or rate_limited.
export class QueryError extends Error {
  constructor(message, kind = "validation") { super(message); this.kind = kind; }
}
export const blank = (v) => v === undefined || v === null || String(v).trim() === "";
export const listed = (v, valid, name) => {
  const value = String(v).trim().toLowerCase();
  if (!valid.includes(value)) throw new QueryError(`${name} must be one of ${valid.join(", ")}`);
  return value;
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const STOPWORDS = new Set(["a", "an", "and", "the", "of", "in", "on", "for", "to", "de", "del", "la", "el", "los", "las",
  "en", "y", "o", "para", "con", "un", "una", "events", "event", "eventos", "evento", "tech", "about", "sobre"]);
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
const COURSE_WORDS = new Set(SYNONYMS.find((group) => group.includes("curso")));
const WORKSHOP_WORDS = new Set(SYNONYMS.find((group) => group.includes("taller")));
const SYNONYM_OF = new Map(SYNONYMS.flatMap((group) => group.map((w) => [w, group])));
const PHRASES = new Set([...SYNONYMS.flat(), ...QUERY_KEYWORD.keys()].filter((w) => w.includes(" ")));
const PHRASE_WORDS = Math.max(2, KEYWORD_WORDS);
const keywordOf = (term) => QUERY_KEYWORD.get(term) ??
  (SYNONYM_OF.get(term) ?? []).map((w) => QUERY_KEYWORD.get(w)).find(Boolean) ?? null;
const escapeRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole words only, a plural allowed.
const termPattern = (alternatives) => new RegExp(`(?:^| )(?:${alternatives.map(escapeRe).join("|")})(?:s|es)?(?= |$)`);

/** The terms of a query, each with the ways a text may say it and the keyword it names. */
export function queryTerms(query) {
  const tokens = words(query).split(" ").filter(Boolean);
  const terms = [];
  for (let i = 0; i < tokens.length; i++) {
    let term = tokens[i];
    for (let n = Math.min(PHRASE_WORDS, tokens.length - i); n > 1; n--) {
      const phrase = tokens.slice(i, i + n).join(" ");
      if (PHRASES.has(phrase)) { term = phrase; i += n - 1; break; }
    }
    if (STOPWORDS.has(term) || terms.some((t) => t.term === term)) continue;
    const keyword = keywordOf(term);
    const alternatives = [...new Set([...(SYNONYM_OF.get(term) ?? [term]), ...(keyword ? KEYWORD_FORMS.get(keyword) : [])])];
    terms.push({ term, keyword, pattern: termPattern(alternatives) });
  }
  return terms;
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

function page(args) {
  const offset = blank(args.offset) ? 0 : Number(args.offset);
  const limit = blank(args.limit) ? EVENT_DEFAULT : Number(args.limit);
  if (!Number.isSafeInteger(offset) || offset < 0) throw new QueryError("offset must be a non-negative integer");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new QueryError("limit must be a positive integer");
  return { offset, limit: Math.min(EVENT_MAX, limit) };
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

const eventUrl = (id) => SITE + "/?event=" + encodeURIComponent(id);
const communityUrl = (id) => SITE + "/?community=" + encodeURIComponent(id);
function staleListing(index, e) {
  if (e.venue_last_seen || index.sources?.[e.via ?? e.source]?.stale) return true;
  // An individual event can be carried forward during a partial source read.
  if (e.last_seen && Number.isFinite(Date.parse(index.generated_at)) && e.last_seen < dayOf(index.generated_at)) return true;
  return null;
}
export function eventDetails(index, e, time = clock()) {
  const { page_read, ...rest } = e; // when we read its page: for the crawl, not for people
  return shown({ ...rest, web_url: eventUrl(e.id), community_url: e.community_id ? communityUrl(e.community_id) : null,
    registration: registrationOf(e), cfp_status: cfpStatus(e, time), credits: creditsOf(e), source_stale: staleListing(index, e) });
}

export function freshness(index, time = clock()) {
  const stale = !(Date.parse(index.generated_at) >= time.now.getTime() - 48 * 3600_000);
  return { generated_at: index.generated_at, today: time.today, stale,
    ...(stale ? { warning: "This index may be out of date. Confirm dates and availability on the organiser's page." } : {}) };
}

// Madrid can denote either a city or a region. A city argument always means
// the city. Match recognised aliases (Donostia / San Sebastián) in both fields.
const cityKey = (s) => plainWords(cityName(s));
// A group may have local chapters. Count each group once per city or region.
const citiesOf = (r) => r.cities?.length ? r.cities : r.city ? [r.city] : [];
const regionsOf = (r) => r.regions?.length ? r.regions : r.region ? [r.region] : [];
function placeFilter(index, value, cityOnly = false) {
  if (blank(value)) return null;
  const place = norm(value);
  if (!cityOnly) {
    if (/^(es|espana|spain|all|todas?)$/.test(place)) return null;
    const code = place.replace(/^es-/, "");
    const region = regionNamed(code === "mc" ? "MU" : code);
    if (region) return (record) => regionsOf(record).includes(region);
  }
  const key = cityKey(place);
  const named = (record) => citiesOf(record).some((city) => cityKey(city) === key);
  if (!key || (!regionOf(cityName(place)) && !municipalitiesNamed(place).length && !index.events.some(named) && !index.communities?.some(named)))
    throw new QueryError("Unknown place. Call list_filters for the regions and cities in the index.", "not_found");
  return named;
}

// For a multi-site event, evaluate province and distance at the same venue.
// The user's location is a town name, never a personal street address.
function nearby(args) {
  const province = blank(args.province) ? null : provinceOf(args.province);
  if (!blank(args.province) && !province) throw new QueryError("Unknown province. Use a Spanish province name.");
  const radius = blank(args.radius_km) ? null : Number(String(args.radius_km).replace(",","."));
  if (radius === null && !province) return null;
  let origin;
  if (radius !== null) {
    if (!Number.isFinite(radius) || radius <= 0) throw new QueryError("radius_km must be a positive distance in km");
    if (blank(args.city)) throw new QueryError("Set city to a Spanish municipality or its five-digit INE code with radius_km");
    if (flag(args.online, "online") || norm(args.format) === "online") throw new QueryError("A radius requires physical locations");
    const matches = municipalitiesNamed(args.city, province);
    if (!matches.length) throw new QueryError("Unknown municipality. Use a Spanish town name or its five-digit INE code.");
    if (matches.length > 1) throw new QueryError("Ambiguous city. Use its INE code: " +
      matches.map(t => t.name + " (" + t.province + ", " + t.code + ")").join(", "));
    origin = matches[0];
  }
  const cache = new Map();
  function closest(record) {
    if (!cache.has(record)) {
      let nearest = null;
      if (!record.online && record.format !== "online") for (const city of citiesOf(record)) {
        if (!origin && args.city && cityKey(args.city) !== cityKey(city)) continue;
        const town = municipality(city, record.region);
        if (!town || (province && town.province !== province)) continue;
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
    details: words([record.organizer, record.community, record.type, record.training && "curso", ...citiesOf(record), record.venue,
      ...citiesOf(record).map(city => municipality(city,record.region)?.province),
      ...regionsOf(record).map((code) => REGIONS[code]), ...(record.tags ?? [])].join(" ")),
    body: words([record.description, ...(record.keywords ?? []), ...(record.topics ?? []),
      record.source, ...(record.also_sources ?? [])].join(" ")),
  });
  return TEXT.get(record);
}

function searchFilters(index, args, includeOnline = true) {
  if (!blank(args.query) && (typeof args.query !== "string" || args.query.length > 256))
    throw new QueryError("query must be text of at most 256 characters");
  const terms = queryTerms(args.query);
  const all = !blank(args.match) && listed(args.match, ["all", "any"], "match") === "all";
  const topic = blank(args.topic) ? null : listed(args.topic, TOPIC_NAMES, "topic");
  const area = nearby(args);
  const region = placeFilter(index, args.region), city = area?.context ? null : placeFilter(index, args.city, true);
  // One score per record even if no_match counts several variants. Most
  // terms first, with title matches ahead of incidental mentions on a tie.
  const scores = new Map();
  function score(record) {
    if (!scores.has(record)) {
      const text = searchText(record), matched = [];
      let weight = 0;
      for (const { term, keyword, pattern } of terms) {
        // "English" finds what is held in English, not what is only described in it.
        const spoken = record.language_basis === "stated" && languageNamed(term);
        const points = pattern.test(text.title) ? 3 : pattern.test(text.details) ? 2 :
          pattern.test(text.body) || (keyword && record.keywords?.includes(keyword)) || (spoken && record.languages.includes(spoken)) ? 1 : 0;
        if (points) { matched.push(term); weight += points; }
      }
      scores.set(record, { matched, weight });
    }
    return scores.get(record);
  }
  return {
    filters: [
      ["query", terms.length, (r) => score(r).matched.length >= (all ? terms.length : 1)],
      ["topic", topic, (r) => r.topics?.includes(topic)],
      ["region", region, (r) => (!r.online || includeOnline) && region(r)],
      ["city", city, (r) => (!r.online || includeOnline) && city(r)],
      ...(area ? [area.filter] : []),
    ],
    // `between` decides among records that match as many terms.
    compare: (a, b, between = 0) => (terms.length && score(b).matched.length - score(a).matched.length) || between ||
      (terms.length && score(b).weight - score(a).weight),
    names: (group) => terms.some(({ term }) => group.has(term)),
    explain: (r) => ({ ...(terms.length && { matched_terms: score(r).matched }), ...area?.explain(r) }),
    area:area?.context,
  };
}

// Never erase occurrences from the index. Group only after filters, before
// pagination, so excluding the first date promotes the next eligible one.
function seriesKey(event) {
  // A training centre gives one course in thirty towns and in several editions.
  if (event.training && event.organizer)
    return JSON.stringify([norm(event.organizer), norm(event.title).replace(/[\s.–-]*\b\d+[ao]? edicion$/, "")]);
  const host = event.community_id || norm(event.organizer);
  if (!host) return event.id;
  // One listing gives the venue's name and another adds its street.
  return JSON.stringify([host, norm(event.title), event.type, event.online, event.region,
    citiesOf(event).map(cityKey).sort(), norm(event.venue).split(",")[0].trim()]);
}

function representatives(rows, keyOf = seriesKey) {
  const groups = new Map();
  for (const event of rows) {
    const key = keyOf(event);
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
function results(index, time, args, name, records, filters, compare, format, all, area, coursesAt) {
  const { offset, limit } = all ? { offset: 0, limit: records.length } : page(args);
  const active = filters.filter(([, set]) => set);
  const passing = (skip) => records.filter((r) => active.every(([key, , test]) => key === skip || test(r)));
  const matches = passing(null);
  const mode = name !== "events" || (all && blank(args.series)) ? "all"
    : blank(args.series) ? "courses" : listed(args.series, ["all","next"], "series");
  const series = mode === "next" ? representatives(matches)
    : mode === "courses" ? representatives(matches, (e) => e.training ? seriesKey(e) : e.id) : null;
  const found = (series ? [...series.keys()] : matches).sort(compare);
  const items = found.slice(offset, offset + limit).map(record => {
    const item = format(record);
    const dates = series?.get(record);
    if (dates?.length > 1) item.series = { matching_dates:dates.length,
      ...(record.training && { matching_places:new Set(dates.flatMap(e => e.online ? [] : citiesOf(e).map(cityKey))).size }),
      following:dates.slice(1,4).map(e => ({id:e.id, start:e.start, ...(record.training && {city:e.city, online:e.online})})) };
    return item;
  });
  const out = { ...freshness(index, time), total: found.length, offset, returned: items.length, [name]: items };
  if (mode === "next" || (series && found.length < matches.length)) out.total_occurrences = matches.length;
  const courses = name === "events" && blank(args.training) ? found.filter((e) => e.training).length : 0;
  if (courses) out.training = { total: courses, position: coursesAt, note: "This many of the results are courses or training sessions (training: true). " +
    "Other events come first unless the search asks for courses or workshops. Each course appears once, with its other dates and towns " +
    "counted in series. Use training=true for these only, training=false to leave them out and series=all for every date." };
  if (area) out.area = area;
  if (offset + limit < found.length) out.next_offset = offset + limit;
  if (!found.length) {
    const optional = active.filter(([key]) => !["dates", "exclude", "id"].includes(key));
    const without = Object.fromEntries(optional.map(([key]) => [key, passing(key).length]));
    out.no_match = { note: "No exact matches. Each count in without drops just that filter.", without };
    // Never suggest something past, already seen, too expensive, or unrelated.
    // Keep an explicit community, topic, type, keyword and CFP requirement.
    const relax = ["min_size", "new_since", "city", "region"].find((key) => without[key]);
    if (relax && active.some(([key]) => ["query", "topic", "type", "community_id", "cfp"].includes(key))) {
      out.no_match.relaxed_filter = relax;
      out.no_match.suggestions = passing(relax).sort(compare).slice(0, Math.min(3, limit)).map(format);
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
  const training = flag(args.training, "training");
  const { filters, compare, names, explain, area } = searchFilters(index, args, online === true);
  const pick = (name, valid) => blank(args[name]) ? null : listed(args[name], valid, name);
  const id = blank(args.id) ? null : eventId(args.id);
  const community = blank(args.community_id) ? null : String(args.community_id).trim();
  const source = norm(args.source), registration = norm(args.registration);
  const type = pick("type", TYPE_NAMES), minSize = pick("min_size", SIZES), cfp = pick("cfp", CFP_FILTERS);
  // Courses outnumber everything else in some towns: they go last, or first
  // when asked for. A group's own agenda stays in the order of its dates.
  const last = names(COURSE_WORDS) ? -1 : training || community || type === "workshop" || names(WORKSHOP_WORDS) ? 0 : 1;
  const level = pick("level", LEVELS), language = blank(args.language) ? null : languageNamed(args.language);
  if (!blank(args.language) && !language) throw new QueryError("language must be one of " + LANGUAGES.join(", "));
  const summary = pick("view", ["full","summary"]) === "summary";
  const format = (e) => {
    const item = eventDetails(index,e,time);
    if (!summary) return {...item, ...explain(e)};
    const { id, title, type, training, borderline, languages, level, signup_until, date, start, end, city, cities, region, regions, online, organizer, community_id, free,
      price_min, currency, registration, spots_left, url, register_url, cfp_status, cfp_url, cfp_end, source, credits, source_stale } = item;
    return shown({id, title, type, training, borderline, languages, level, signup_until, date, start, end, city, cities, region, regions, online, organizer, community_id, free,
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
    ["training", training !== null, (e) => Boolean(e.training) === training],
    ["language", language, (e) => e.languages?.includes(language)],
    ["level", level, (e) => e.level === level || e.level === "all"],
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
    compare(a, b, last * (Number(Boolean(a.training)) - Number(Boolean(b.training))) || doubt(a, b)) || byDate(a, b),
  format, env.all, area, ["first", "mixed", "last"][last + 1]);
}

// Join by the index's stable identifier. Similar names in different cities
// are not grounds for assuming two communities are the same.
export function findCommunities(index, args = {}, env = {}) {
  const time = clock(env.now);
  const { filters, compare, explain, area } = searchFilters(index, args);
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
  const out = results(index, time, args, "communities", index.communities ?? [], [
    ["id", id, (c) => c.id === id],
    ["has_events", hasEvents !== null, (c) => byGroup.has(c.id) === hasEvents],
    ["network", network, (c) => Object.hasOwn(c.socials ?? {}, network)],
    ["format", format, (c) => c.format === format],
    ["type", type, (c) => c.type === type || (type === "meetup" && c.type === "tech-meetup")],
    ...filters,
  ], (a, b) => compare(a, b) || Number(byGroup.has(b.id)) - Number(byGroup.has(a.id)) ||
    (byGroup.has(a.id) && byDate(byGroup.get(a.id).next, byGroup.get(b.id).next)) || a.name.localeCompare(b.name, "es"),
  (c) => {
    const group = byGroup.get(c.id), e = group?.next;
    return { ...shown(c), ...explain(c), web_url: communityUrl(c.id), upcoming_count: group?.count ?? 0,
      next_event: e ? shown({ id: e.id, title: e.title, date: e.date, start: e.start, city: e.city, cities: e.cities, online: e.online,
        source: e.source, credits: creditsOf(e), url: e.url, register_url: e.register_url, web_url: eventUrl(e.id),
        source_stale: staleListing(index, e) }) : null };
  }, env.all, area);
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
  const training = events.filter((e) => e.training).length;
  return {
    ...freshness(index, time), total: events.length, events: events.length - training, training, distinct_series:representatives(events).size,
    types: count(events.map((e) => e.type)), topics: count(events.flatMap((e) => e.topics ?? [])),
    keywords: Object.fromEntries(Object.entries(count(events.flatMap((e) => e.keywords ?? []))).slice(0, 60)),
    languages: count(events.flatMap((e) => e.languages ?? [])), levels: count(events.map((e) => e.level)),
    regions: Object.fromEntries(Object.entries(count(local.map((e) => e.region))).map(([code, n]) => [code, { name: REGIONS[code], events: n }])),
    cities: count(local.flatMap((e) => [...new Set(citiesOf(e).map(cityName))])), online: events.filter((e) => e.online).length,
    provinces: count(local.flatMap(e => [...new Set(citiesOf(e).map(city => municipality(city,e.region)?.province))])),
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
        [...new Set(citiesOf(c).map(city => municipality(city,c.region)?.province))])),
      cities: count(groups.flatMap((c) => [...new Set(citiesOf(c).map(cityName))])) },
    sources: index.sources,
  };
}
