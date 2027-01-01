// data/events.json: upcoming tech events in Spain, from every source in
// lib/sources. Run daily; the MCP server (api/mcp.js) searches the file, which
// the site serves at /api/v1/events.json.
//
//     node scripts/events.mjs --out data/events.json   # crawl everything, as the daily workflow does
//     node scripts/events.mjs --only luma,mlh          # some sources, into _site/
//
// What is stored of an event is what a person needs to decide and sign up:
// what it is (type, topics, keywords read from its text as api/_classify.js
// reads a job posting), when, where, what it costs, how many people, and the
// link to register. Descriptions are cut short; nothing about any attendee.
//
// A source that fails never fails the run: its events still upcoming in the
// previous index (the --out file, or EVENTS_PREVIOUS_URL) are carried over
// and the source is reported as stale. A source that answers does not always
// list everything it has (Meetup's search returns a different sample each
// time), so an event it gave within the last GRACE_DAYS stays too, unless its
// page is gone or the source always lists everything (`complete`). A partial
// response gets one week, and what comes from a site that did not answer stays until its day. A site that refuses us for a week is no longer asked
// until someone looks (lib/refusals.mjs). first_seen is the day an event entered the index.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BROWSER_HOSTS, client, jsonLd, learnedBrowserHosts } from "../lib/http.mjs";
import { shutdownBrowser } from "../lib/camoufox.mjs";
import { UNREAD, closedHosts, remember } from "../lib/refusals.mjs";
import { allowedIndex, sourcesOff, switchedOff } from "../api/_reading.js";
import { reviewedPage } from "../api/_sarao.js";
import { withoutContacts } from "../lib/contacts.mjs";
import { textOf } from "../lib/html.mjs";
import { completeDeadlines } from "../lib/deadlines.mjs";
import { completeFromPages } from "../lib/eventpages.mjs";
import { completePrices } from "../lib/ticketprices.mjs";
import { excerpt, ofItsDays } from "../lib/excerpts.mjs";
import { DETAIL_FIELDS, addDetails, cleanText, detailsOf } from "../api/_details.js";
import { inSpain } from "../lib/coverage.mjs";
import { REGIONS, canonicalCity, clockIn, dayOf, isTech, keywordsOf, knownScale, localIso, mainTopics, norm, offTopic, regionIn, regionNamed, regionOf, relevance, sizeOf, topicsOf, typeOf } from "../lib/classify.mjs";
import { corrected, listedGroups, withLastMeeting } from "../lib/alive.mjs";
import { directoryRows, linkCommunities, platformCommunities, publicCommunities, publicUrl, socialsOf } from "../lib/socials.mjs";
import { SOURCES } from "../lib/sources/index.mjs";
import { conferenceRegion } from "../lib/sources/confsites.mjs";
import { distanceKm, municipality } from "../api/_municipalities.js";
import { geographicSummary } from "./coverage.mjs";

export const VERSION = 3;
/** Changes with the rules that read a text: what is kept from an index with other rules is read again. */
const RULES = 4;
/** Days an upcoming event stays after its source last listed it. */
const GRACE_DAYS = 3, PARTIAL_DAYS = 7;
// Tags first: "a &lt;b&gt;" is text, and the second pass is for text escaped twice.
const plain = (s) => textOf(textOf(s));
const clip = (s, event) => excerpt(plain(s), event);
const number = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Date.parse rolls a non-existent day such as February 30 into March.
function dateTime(value, zone) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(value)) return null;
  const day = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(value)) || new Date(day).toISOString().slice(0, 10) !== day) return null;
  try { return localIso(value, zone ?? "Europe/Madrid"); } catch { return null; }
}

// An organiser can announce the month and not the day yet. The event takes the whole month, so that
// date filters find it and it expires with it, and date_precision keeps anyone from naming a day.
const monthOf = (value) => {
  const [, year, month] = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? "") ?? [];
  return month ? { start: `${value}-01`, end: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) } : null;
};

const COURSE = /(?<!\b(?:inicio|fin|final|principio) de )\bcursos?\b|\bcurs d|\bcourses?\b|\btitulo oficial\b|\bformaciones\b|\bcode club\b/;
// What a course of several days says of itself when its title does not.
const LESSONS = /^curso\b|\beste curso\b|\bthis course\b|\bresultados de aprendizaje\b|\bsesiones formativas\b/;
/** A course or a class: the index holds events, so it stays out. */
export const isCourse = (e) => /\bcoding bootcamp\b/.test(norm(e.title)) || (["workshop", "talk", "event"].includes(e.type) &&
  (COURSE.test(norm(e.title)) || (Date.parse(e.end) - Date.parse(e.start) > 2 * 86_400_000 && LESSONS.test(norm(e.description)))));

/** A source's record as the index stores it, or null when it is not a tech event. */
export function normalize(raw, diagnostics) {
  const title = typeof raw?.title === "string" && plain(raw.title);
  const url = publicUrl(raw?.url);
  const month = monthOf(raw?.month), start = month?.start ?? dateTime(raw?.start, raw?.timezone);
  if (!title || !start || !url) {
    if (diagnostics && typeof diagnostics === "object") diagnostics.invalid = (diagnostics.invalid ?? 0) + 1;
    return null;
  }
  const date = dayOf(start);
  let end = month?.end ?? dateTime(raw.end, raw.timezone);
  if (end && (dayOf(end) < date || (start.includes("T") && end.includes("T") && Date.parse(end) < Date.parse(start)))) end = null;
  if (raw.country && !inSpain(raw.country)) return null;
  const description = cleanText(withoutContacts(plain(raw.description)), title);
  // A directory's own tags say the subject better than a word its text says in passing.
  const about = raw.tags ?? description;
  const text = `${raw.title} ${raw.organizer ?? ""} ${about} ${raw.keywords ?? ""}`;
  // Only a hand-curated list of tech events is trusted whole. Anywhere else,
  // a tech community's own calendar included (it also carries its dinners and
  // its causes), the title or organiser has to say tech, or the description
  // touch two topics: one stray "startup" in a blurb is not enough.
  const dropped = () => { if (diagnostics && typeof diagnostics === "object") diagnostics.off_topic = (diagnostics.off_topic ?? 0) + 1; return null; };
  if (!raw.trusted && !(isTech(`${raw.title} ${raw.organizer ?? ""}`) || (isTech(text) && mainTopics(text) >= 2))) return dropped();
  // A social invitation from a tech group can repeat weekly even when
  // the organiser is the only mention of technology on the entire page.
  if (!raw.trusted && /^(?:cafe|coffee|afterwork|drinks)\b/.test(norm(title)) && !isTech(title + " " + description)) return dropped();
  const said = `${raw.organizer ?? ""}. ${about} ${raw.keywords ?? ""}`;
  const verdict = relevance({ title, organizer: raw.organizer, venue: raw.venue, description: `${about} ${raw.keywords ?? ""}`, source: raw.source, type: raw.fallback_type });
  if (verdict === "no") return dropped();
  const place = canonicalCity(raw.city);
  const region = regionOf(place, raw.region_hint) ?? municipality(place)?.region ?? regionIn(raw.place_text) ?? regionIn(raw.address);
  // Some organisers announce only a region or island. Keep that information
  // without passing it off as a city or assigning the regional capital.
  const island = /^(tenerife|mallorca|gran canaria|menorca)$/i.test(place);
  const city = island || (regionNamed(place) && !/^(madrid|murcia|ceuta|melilla)$/i.test(place)) ? null : place;
  const cities = Array.isArray(raw.cities) ? [...new Set(raw.cities.map(canonicalCity).filter(Boolean))] : [];
  const attendees = number(raw.attendees), capacity = number(raw.capacity);
  const people = Math.max(attendees ?? 0, capacity ?? 0) || null;
  const price = raw.price_min >= 0 ? number(raw.price_min) : null;
  const cfp_start = dateTime(raw.cfp_start, raw.timezone);
  const sourceId = raw.source_id == null || raw.source_id === "" ? `${start}:${linkKey(url)}` : raw.source_id;
  const type = typeOf(title, raw.fallback_type ?? "event", description);
  if (isCourse({ title, type, start, end, description })) {
    if (diagnostics && typeof diagnostics === "object") diagnostics.courses = (diagnostics.courses ?? 0) + 1;
    return null;
  }
  // Sources give the same instant in UTC, in Madrid or in the organiser's own zone.
  const clock = (iso) => clockIn(iso, region === "CN" ? "Atlantic/Canary" : "Europe/Madrid");
  const event = {
    id: createHash("sha1").update(`${raw.source}:${sourceId}`).digest("hex").slice(0, 10),
    title, type, ...(verdict === "borderline" && { borderline: true }),
    topics: topicsOf(title, said), keywords: keywordsOf(title, said),
    date, start: clock(start), end: clock(end), ...(month && { date_precision: "month" }),
    city, ...(cities.length ? { cities } : {}), region, region_name: REGIONS[region] ?? null,
    ...(raw.regions?.length > 1 && { regions:raw.regions }),
    venue: withoutContacts(raw.venue) || (island ? place : null), address: withoutContacts(raw.address) || null, lat: number(raw.lat), lon: number(raw.lon),
    online: Boolean(raw.online), organizer: typeof raw.organizer === "string" && !/^personal$/i.test(raw.organizer.trim()) ? raw.organizer : null,
    description: clip(description, { source: raw.source, url, title, start: clock(start), end: clock(end), city }),
    free: raw.free ?? (price == null ? null : price === 0), price_min: price || null, currency: price ? raw.currency ?? "EUR" : null,
    // How many people: who has signed up so far and the room's limit, as the
    // source gives them; size is their order of magnitude, or a past edition's.
    attendees, capacity, size: sizeOf(people) ?? knownScale(raw.title), size_basis: people ? "source" : knownScale(raw.title) ? "past editions" : null,
    registration: raw.registration ?? null, approval: raw.approval ?? null, spots_left: number(raw.spots_left),
    account_required: raw.account ?? null,
    cfp_url: publicUrl(raw.cfp_url), ...(cfp_start ? { cfp_start } : {}), cfp_end: dateTime(raw.cfp_end, raw.timezone),
    url, register_url: publicUrl(raw.register_url) ?? url, via: null, last_seen: null,
    // Where to follow the organiser: the community's accounts, by network.
    community: null, community_id: null, socials: socialsOf(Object.values(raw.socials ?? {})),
    source: raw.source, also: [], first_seen: null,
  };
  addDetails(event, detailsOf({ title, description: ofItsDays(description, event), date, end, online: event.online }));
  return resize(event);
}

/** The size of an event follows the people its data give. */
function resize(event) {
  const people = Math.max(event.attendees ?? 0, event.capacity ?? 0) || null;
  if (people) [event.size, event.size_basis] = [sizeOf(people), "source"];
  return event;
}

/** An event kept from an index that older rules read, read again from what is stored of it. */
export function reread(event) {
  const description = cleanText(event.description, event.title), said = `${event.organizer ?? ""}. ${description}`;
  event.description = clip(description, event);
  event.topics = topicsOf(event.title, said);
  event.keywords = keywordsOf(event.title, said);
  if (relevance({ ...event, description }) === "borderline") event.borderline = true; else delete event.borderline;
  return resize(addDetails(event, detailsOf({ ...event, description: ofItsDays(description, event) })));
}

/** Ignore tracking, but keep IDs such as /location-detail/?id=...&city=Valencia. */
export function linkKey(value) {
  if (!publicUrl(value)) return null;
  const url = new URL(value);
  const host = url.host.replace(/^www\./, "").replace(/^lu\.ma$/, "luma.com");
  let path = url.pathname.replace(/\/$/, "");
  const ticket = /^eventbrite\.[a-z.]+$/.test(host) && path.match(/^\/e\/(?:.*-)?(\d{7,})$/);
  if (ticket) return "eventbrite:" + ticket[1];
  if (host === "meetup.com") path = path.toLowerCase().replace(/^\/[a-z]{2}-[a-z]{2}\//, "/");
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:utm.*|ref|referrer|fbclid|gclid|aff|eventOrigin)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return host + path + url.search + (/^#(?:!?\/|elementor-tab-title-\d+$)/.test(url.hash) ? url.hash : "");
}

// "E-Show" and "X-Ops" are one word each, or "E-Show Madrid" reads as "Show Madrid".
// "10º EmpleaTECH" and "EmpleaTECH" are one event: the edition number says nothing else.
// Catalan and Galician calendars translate the common words of a Spanish title.
const SPANISH = { jornades: "jornadas", xornadas: "jornadas", lliure: "libre", congres: "congreso", dades: "datos", ciberseguretat: "ciberseguridad", intelligencia: "inteligencia" };
const titleWords = (title) => new Set(norm(title).replace(/\b\d{1,3}(?:[oa]|st|nd|rd|th)\b/g, "").replace(/(^|\s)#(?=[a-z])/g, "$1").replace(/(?<!\d)20\d\d\b/g, "").replace(/\b([a-z])-(?=[a-z])/g, "$1")
  .split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 || /^(ai|ia|ui|ux|js|go|c#)$/.test(w)).map((w) => SPANISH[w] ?? w));
// "Women in Blockchain Talks × Talent Arena" is that group's session at Talent Arena, not the fair.
const isGuestOf = (a, b) => {
  const [own, host, more] = norm(a.title).split(/\s[×x]\s/).map(titleWords), other = titleWords(b.title);
  return Boolean(host && !more && other.size) && [...other].every((w) => host.has(w)) && ![...own].some((w) => other.has(w));
};
/** Two titles naming one event: "HackEPS" and "HackEPS 2026", or the same words reordered. */
function sameTitle(a, b) {
  // Distinct parts of a series may share all the long words ("Lab #1", "Lab #2").
  const numbers = (s) => s.replace(/\b20\d\d\b/g, "").match(/\b\d+\b/g)?.join(",");
  const left = numbers(a.title), right = numbers(b.title);
  if (left && right && left !== right) return false;
  if (isGuestOf(a, b) || isGuestOf(b, a)) return false;
  const [x, y] = [titleWords(a.title), titleWords(b.title)];
  const shared = [...x].filter((w) => y.has(w)).length;
  // The words two titles share that say which event it is: not the city, not "meetup".
  const place = new Set([...titleWords(a.city ?? ""), ...titleWords(b.city ?? "")]);
  const telling = [...x].filter((w) => y.has(w) && !place.has(w) && !COMMON.has(w));
  const timed = a.start.includes("T") && b.start.includes("T") && Date.parse(a.start) === Date.parse(b.start);
  if (norm(a.title) === norm(b.title)) {
    if (!a.organizer || !b.organizer || norm(a.organizer) === norm(b.organizer)) return true;
    // The local chapters of a group can all post the same webinar.
    if (a.online && timed && a.description?.length >= 80 && a.description === b.description) return true;
  }
  if (a.source === b.source && !POSTS.has(a.source)) return false;
  if ([a.source,b.source].some(source => LISTINGS.has(source)) && a.city && b.city) {
    const brand = title => compactTitle(norm(title).replace(/^\d{1,3}[oa]\s+/, "").split(/\s[-–—]\s|:\s/)[0]
      .replace(/^mobile world congress\b/, "mwc").replace(/^mwc barcelona\b/, "mwc")
      .replace(/\b20\d\d\b(?:\s*\([^)]*edicion\))?$/, "").replace(/^4yfn barcelona$/, "4yfn"));
    const name = brand(a.title);
    if ((name.length >= 8 || name === "mwc" || name === "4yfn") && name === brand(b.title)) return true;
  }
  // Some calendars append an edition year to a brand written as a single word.
  if (timed && a.city && b.city && a.type === b.type && x.size && y.size &&
      [...x].join("").length >= 8 && [...x].join("") === [...y].join("")) return true;
  if (telling.length && shared / (x.size + y.size - shared) >= 0.6) return true;
  // A directory names a conference in two words ("Devfest Lleida") or spells it
  // its own way ("CDTM VLC Hacks"); the organiser's page adds a tagline. Between
  // two organisers' pages the longer title is another event, a talk at that conference.
  // A technology in common ("Cloud Native") does not say which event it is.
  const directory = DIRECTORIES.has(a.source) || DIRECTORIES.has(b.source);
  if (directory && ((telling.length && shared >= 2 && shared === Math.min(x.size, y.size)) || (telling.length >= 2 && !isTech(telling.join(" "))) ||
    compactTitle(a.title) === compactTitle(b.title) || (brandOf(a).length >= 8 && brandOf(a) === brandOf(b)))) return true;
  // "CodeRioja 2027" is the "DevFest [CodeRioja]" of that day: a brand written as one long word.
  if (directory && telling.length === 1 && Math.min(x.size, y.size) === 1 && telling[0].length >= 8 && !isTech(telling[0])) return true;
  // Starting the same minute in the same city, two titles that share a telling
  // word are one event listed twice, often once translated.
  if (timed && a.city && b.city && shared >= 2 && telling.length >= 1) return true;
  // Online there is no city to compare, so it takes more words.
  if (timed && a.online && b.online && telling.length >= 3) return true;
  // A post announces an event in its own words, and two channels announce the
  // same one differently: in one city on one day, one telling word in common
  // is enough. A post wrongly folded into an event costs only the post.
  if (!(POSTS.has(a.source) || POSTS.has(b.source)) || !a.city || !b.city) return false;
  return telling.some((w) => w.length >= 5);
}
const POSTS = new Set(["telegram", "x"]);
const LISTINGS = new Set(["one", "afe", "startupjobs", "symposium"]);
const COMMON = new Set(["meetup", "charla", "charlas", "taller", "talleres", "evento", "eventos", "workshop", "conference", "conferencia",
  "community", "comunidad", "proximo", "proxima", "noviembre", "diciembre", "enero", "febrero", "marzo", "abril", "junio", "julio",
  "agosto", "septiembre", "octubre", "jueves", "viernes", "sabado", "domingo", "lunes", "martes", "miercoles", "edicion", "online",
  "hackathon", "hackaton", "summit", "congreso", "congress", "jornadas", "conf", "day", "days", "tech", "europe", "spain", "espana",
  "global", "world", "international", "open", "edition", "networking", "session", "sesion", "the", "and", "con", "para", "for", "with",
  "del", "los", "las", "una", "how", "como"]);
const DIRECTORIES = new Set(["developers.events", "confs.tech", "dev.events", "eventos.wiki", "hackathonhub", "mlh", "wordcamp", "conference-sites", "confwatch", "techconf", "congresses", "venues", "research"]);
// They list what others organise and link to it.
const CALENDARS = new Set([...DIRECTORIES, ...LISTINGS, "sarao", "saraos", "hackbarna"]);
const compactTitle = (title) => norm(title).replace(/artificial intelligence/g, "ai").replace(/machine learning/g, "ml").replace(/[^a-z0-9+#]/g, "");
// "Gen AI Summit 2027" and "GenAI Summit EU 2027": one directory adds where it is held, or the year.
const brandOf = (e) => compactTitle(norm(e.title).replace(/\b(?:eu|europe|europa|spain|espana|iberia|20\d\d)\b/g, " ")
  .replace(e.city ? norm(e.city) : /$^/, " "));
const minute = (iso) => Math.floor(Date.parse(iso) / 60_000);
const slot = (e) => e.start.includes("T") ? minute(e.start) : e.date;
const sameTime = (a, b) => !a.start.includes("T") || !b.start.includes("T") || slot(a) === slot(b);
// One fair under two addresses, or a show that is one of its halls.
const PART_OF = new Map([["techshowmadrid.es/e-show", "madridtechshow.es"], ["techshowmadrid.es", "madridtechshow.es"], ["lareiraconf.es", "pintegaconf.es"],
  // Two user groups, one Saturday at Espaitec: a single ticket names both bootcamps.
  ["powerplatformcastellon.es", "globalaicastellon.es"]]);
const isPart = (e) => PART_OF.has(linkKey(e.url)) && linkKey(e.url).includes("/");
// A home page in another language is the same page: genaisummit.eu and genaisummit.eu/en.
const pageKey = (url) => linkKey(url)?.replace(/^([^/]+)\/(?:en|es|ca|eu|gl|va)$/, "$1");
const linksOf = (event) => [...new Set([event.url, event.register_url, ...(event.also ?? [])].map(pageKey).filter(Boolean).flatMap((k) => PART_OF.has(k) ? [k, PART_OF.get(k)] : [k]))];

// One evening of a Meetup group. Whoever links it means that one, whatever hour they give.
const OCCURRENCE = /^meetup\.com\/[^/]+\/events\/\w+$/;

const near = (a, b) => {
  if (a.city === b.city) return true;
  const [x, y] = [a, b].map((e) => e.city && municipality(e.city, e.region));
  return Boolean(x && y && distanceKm(x, y) <= 25);
};
// The names in a title, without the year, the edition or a leading article.
const names = (e) => {
  const parts = norm(e.title).split(/\s[-–—|]\s|:\s/).map((part) => compactTitle(part
    .replace(/\b20\d\d\b|['’]\d\d\b|\b\d{1,3}(?:[oa]|st|nd|rd|th)\b|\b(?:primera?|segund[ao]|tercera?|cuart[ao]|quint[ao]|sext[ao]|septim[ao]|octav[ao]|noven[ao]|decim[ao]|edicion|edicio|edition)\b/g, "")
    .trim().replace(/^(?:el|la|els|les|los|las|the)\s+/, "")));
  return new Set(POSTS.has(e.source) ? parts.slice(0, 1) : parts.filter(Boolean));
};
/** One edition whose calendars count the day before it, or name the next town. */
function sameEdition(a, b) {
  if (a.source === b.source || a.online || b.online || !a.city || !b.city || !near(a, b)) return false;
  const [x, y] = [names(a), names(b)], [first, last] = [a, b].sort((m, n) => m.date.localeCompare(n.date));
  const whole = (e) => !e.start.includes("T") || dayOf(e.end ?? e.start) > e.date;
  if (a.date !== b.date && !((whole(a) || whole(b)) && Date.parse(last.date) - Date.parse(dayOf(first.end ?? first.start)) <= 86_400_000)) return false;
  if (a.date === b.date && a.city === b.city) return false;
  if (x.size === 1 && y.size === 1 && [...x][0].length >= 8 && x.has([...y][0])) return true;
  if (a.date !== b.date) return false;
  // "ADVANCED FACTORIES - Feria Industrial y Congreso": a list of fairs says after the name what it is.
  if ((LISTINGS.has(a.source) || LISTINGS.has(b.source)) && [...x][0]?.length >= 8 && [...x][0] === [...y][0]) return true;
  const [p, q] = [titleWords(a.title), titleWords(b.title)], shared = [...p].filter((w) => q.has(w));
  return sameTime(a, b) && shared.filter((w) => !COMMON.has(w)).length >= 3 && shared.length / (p.size + q.size - shared.length) >= 0.75;
}
/** A ticket of its own for one room of an event, inside its hours and at its venue. */
const sameRoom = (a, b) => {
  const [whole, room] = Date.parse(a.end) - Date.parse(a.start) >= Date.parse(b.end) - Date.parse(b.start) ? [a, b] : [b, a];
  const [brand] = titleWords(whole.title);
  return Boolean(a.start.includes("T") && b.start.includes("T") && a.end && b.end && a.city === b.city && a.venue && norm(a.venue) === norm(b.venue)
    && Date.parse(room.start) >= Date.parse(whole.start) && Date.parse(room.end) <= Date.parse(whole.end) && slot(a) !== slot(b)
    && /^(?:sala|room|track|escenario|stage)\b/.test(norm(room.title)) && brand?.length >= 8 && titleWords(room.title).has(brand));
};
/** One evening sold under several names: "Tech and Business Networking", "Engineering and Business Networking". */
const sameTemplate = (a, b) => {
  const cut = (e) => e.title.split(" | "), rest = (e) => norm(e.description).replaceAll(norm(cut(e)[0]), "");
  return a.source === b.source && a.start.includes("T") && slot(a) === slot(b) && a.end === b.end && a.city === b.city && Boolean(a.venue) && a.venue === b.venue
    && cut(a).length === 2 && cut(b).length === 2 && cut(a)[1] === cut(b)[1] && cut(a)[0] !== cut(b)[0]
    && rest(a).length >= 60 && rest(a) !== norm(a.description) && rest(a).slice(0, 60) === rest(b).slice(0, 60);
};

// Same-day game jams often use the provincial capital in ticket listings.
// Match the named host, never just the date, city or the global series.
function sameJam(a,b) {
  if (b.source !== "globalgamejam" || a.source === b.source || a.online !== b.online ||
      a.type !== "hackathon" || !a.region || a.region !== b.region) return false;
  const site = title => compactTitle(norm(title).replace(/^(ggj?\d{2}|global game jam)\b/, "").replace(/\b20\d\d\b/g, ""));
  const name = site(a.title);
  if (name.length >= 6 && name !== "gamejam" && name === site(b.title)) return true;
  const campus = a.city && "42" + compactTitle(a.city);
  return campus && a.city === b.city && name === campus && site(b.title).startsWith(campus);
}

// A chapter's page names only its own half of a day that two groups share, and
// the ticket page may open the doors an hour earlier.
const BOOTCAMP = /\bglobal ai bootcamp\b/;
const sameBootcamp = (a, b) => b.source === "globalai" && a.source !== b.source && !a.online && !b.online &&
  a.city && a.city === b.city && BOOTCAMP.test(norm(b.title)) && BOOTCAMP.test(norm(`${a.title} ${a.description ?? ""}`));
// Google Developer Groups post on Meetup and on Bevy, which translates the title.
const chapter = (e) => norm(e.organizer).replace(/^google developer groups?\b/, "gdg");
const sameChapter = (a, b) => a.source !== b.source && [a.source, b.source].includes("bevy") && a.organizer && chapter(a) === chapter(b) &&
  a.start.includes("T") && b.start.includes("T") && slot(a) === slot(b) && a.online === b.online && a.city === b.city;
// One list links the front page of a conference's own site, the other the page of this edition.
const sameSite = (a, b) => {
  const [x, y] = [a, b].map((e) => pageKey(e.url) ?? ""), [front, page] = x.length < y.length ? [x, y] : [y, x];
  const words = titleWords(b.title);
  return a.source !== b.source && front !== "" && !front.includes("/") && page.startsWith(`${front}/`) && !a.online && !b.online && a.city && a.city === b.city
    && a.end && dayOf(a.end) === dayOf(b.end ?? "") && [...titleWords(a.title)].filter((w) => words.has(w) && !COMMON.has(w)).length >= 2;
};
// A directory gives a group's evening its series name, "Women in Tech: Meetup", and the group the talk of that night.
const sameHost = (a, b) => a.source !== b.source && (DIRECTORIES.has(a.source) || DIRECTORIES.has(b.source)) && !a.online && !b.online
  && Boolean(a.organizer && a.venue && a.city) && a.start.includes("T") && b.start.includes("T") && slot(a) === slot(b) && a.city === b.city
  && norm(a.organizer) === norm(b.organizer) && norm(a.venue) === norm(b.venue);
// Two calendars can disagree on the hour of the event whose page both link.
const samePage = (a, b, shared) => shared && a.source !== b.source && norm(a.title) === norm(b.title) && a.city === b.city;

function sameCrossPost(a,b) {
  return a.source === "meetup" && b.source === "meetup" && !a.online && !b.online &&
    a.city && a.city === b.city && a.venue && a.venue === b.venue &&
    a.description?.length >= 150 && a.description === b.description &&
    Math.abs(minute(a.start) - minute(b.start)) <= 30 &&
    norm(a.organizer).replace(/ \d+$/,"") === norm(b.organizer).replace(/ \d+$/,"") &&
    norm(a.title).replace(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s? /g, "") ===
    norm(b.title).replace(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s? /g, "");
}

// The organiser's page counts the welcome and its Meetup group the first talk,
// so one evening starts an hour apart. The same organiser at the same door,
// under one title, is that evening and not a second one.
const doorOf = (e) => {
  const [, street, number] = /([a-z]{4,}),? (?:n[ºo]\.? ?)?(\d{1,4})\b/.exec(norm(e.address ?? e.venue ?? "")) ?? [];
  return street && `${street} ${number}`;
};
function sameEvening(a, b) {
  return a.source !== b.source && !a.online && !b.online && a.city && a.city === b.city &&
    a.start.includes("T") && b.start.includes("T") && Math.abs(minute(a.start) - minute(b.start)) <= 60 &&
    a.organizer && b.organizer && norm(a.organizer) === norm(b.organizer) &&
    doorOf(a) && doorOf(a) === doorOf(b) && sameTitle(a, b);
}

// One organiser sells the same evening under several names: "Tech and Business
// Networking | X - Madrid", "Blockchain and Business Networking | X - Madrid".
// Same page, same minute, same address, and all but the first word the same.
function sameListing(a, b) {
  if (a.source !== b.source || a.start !== b.start || !a.start.includes("T") || a.end !== b.end || !a.address || a.address !== b.address) return false;
  const rest = (e) => norm(e.title).split(" ").slice(1).join(" ");
  return rest(a).split(" ").length >= 5 && rest(a) === rest(b);
}

// A directory may give the first day of a conference and another the main one.
const editionOf = (e) => DIRECTORIES.has(e.source) && e.city ? compactTitle(norm(e.title).split(/\s[-–—]\s/)[0]) + "|" + norm(e.city) : null;
const overlap = (a, b) => a.date <= dayOf(b.end ?? b.start) && b.date <= dayOf(a.end ?? a.start);

// Prefer a precise deadline over a calendar day. When providers disagree,
// leave the link available for verification but do not claim the call is open.
function mergeCall(first, event) {
  if (!event.cfp_url || first.cfp_conflict) return;
  const a = first.cfp_url && first.cfp_end, b = event.cfp_end;
  const conflict = a && b && (dayOf(a) !== dayOf(b) || (a.includes("T") && b.includes("T") && minute(a) !== minute(b)));
  first.cfp_url ??= event.cfp_url;
  if (conflict || event.cfp_conflict) {
    first.cfp_conflict = true;
    first.cfp_end = null;
    return;
  }
  if (linkKey(first.cfp_url) !== linkKey(event.cfp_url)) return;
  if (event.cfp_start) first.cfp_start ??= event.cfp_start;
  if (!a || (b?.includes("T") && !a.includes("T"))) first.cfp_end = b;
}

// Fill absent fields only. A free offer must not acquire a price from a different listing.
const FILL = ["description", "organizer", "venue", "address", "lat", "lon", "end", "free", "price_min", "currency", "attendees",
  "capacity", "registration", "approval", "spots_left", "account_required", "city", "region", "region_name"];
// Read from a text. Whatever was goes with its words, in `evidence`.
const SAID = DETAIL_FIELDS.filter((field) => !FILL.includes(field));

// A month alone gives way to a listing of the same event that already has the day.
function withoutKnownMonths(events) {
  const dated = events.filter((e) => !e.date_precision);
  return events.filter((e) => !e.date_precision || !dated.some((other) => other.date >= e.date && other.date <= e.end &&
    (linksOf(other).some((key) => linksOf(e).includes(key)) || (e.city && e.city === other.city && sameTitle(e, other)))));
}

/** One record per event: same link or sign-up link, or the same day and city under one title.
 * The first seen wins (callers pass sources in precedence order) and takes
 * what it lacks from the others, whose links it keeps in `also`. */
export function dedupe(events, carried = new Set()) {
  const byId = new Map(), byDay = new Map(), byEdition = new Map(), out = [];
  const around = (date) => [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].flatMap((n) => byDay.get(daysBefore(date, n)) ?? []);
  const known = withoutKnownMonths(events);
  for (const event of [...known.filter((e) => !isPart(e)), ...known.filter(isPart)]) {
    const day = byDay.get(event.date) ?? byDay.set(event.date, []).get(event.date);
    const links = linksOf(event);
    // A programme or registration form may serve several dates or sessions.
    // A common host and time alone are not proof that two talks are one.
    const compatible = (other) => {
      // Regional qualifying windows share a single calendar link. Some
      // start on the same day and have different deadlines.
      if (event.source === "ciberliga" && other.source === event.source) return event.id === other.id;
      return event.online || !event.region || !other.region || event.region === other.region;
    };
    const match = byId.get(event.id) ?? day.find(({ item, keys }) => compatible(item) && links.some((k) => keys.has(k) && (sameTime(item, event) || OCCURRENCE.test(k))))
      ?? day.find(({item, keys}) => sameJam(item,event) || sameCrossPost(item,event) || sameEvening(item,event) || sameListing(item,event) || sameBootcamp(item,event) || sameChapter(item,event) || sameSite(item,event) || samePage(item,event,links.some((k) => keys.has(k))) || sameRoom(item,event) || sameTemplate(item,event))
      ?? (editionOf(event)?.length >= 12 ? byEdition.get(editionOf(event))?.find(({ item }) => overlap(item, event)) : undefined)
      ?? day.find(({ item }) => (sameTime(item, event) || (item.source !== event.source && norm(item.title) === norm(event.title)
          && Math.abs(Date.parse(item.start) - Date.parse(event.start)) <= 30 * 60_000))
        && compatible(item) && (!item.city || !event.city || norm(item.city) === norm(event.city))
        && item.online === event.online && sameTitle(item, event))
      ?? day.find(({ item, series }) => sameHost(item, event) || (series && sameTime(series, event) && series.city === event.city && sameTitle(series, event)))
      ?? around(event.date).find(({ item }) => compatible(item) && sameEdition(item, event));
    // Whoever saved the other listing still finds the event.
    if (match) match.item.also_ids = [...new Set([...(match.item.also_ids ?? []), event.id, ...(event.also_ids ?? [])])].filter((id) => id !== match.item.id);
    if (match && carried.has(event) && !carried.has(match.item)) continue;
    // The group's own page has the hour, not the calendar that lists its evening.
    if (match && event.source === "meetup" && match.item.source !== "meetup" && !sameTime(match.item, event)
        && (match.keys.has(pageKey(event.url)) || (CALENDARS.has(match.item.source) && match.item.via !== "reviewed" && sameEvening(match.item, event))))
      [match.item.start, match.item.end] = [event.start, event.end ?? match.item.end];
    const record = match ?? { item: event, keys: new Set() };
    links.forEach((key) => record.keys.add(key));
    byId.set(event.id, record);
    const first = match?.item;
    if (!first) {
      out.push(event);
      day.push(record);
      const edition = editionOf(event);
      if (edition) byEdition.set(edition, [...(byEdition.get(edition) ?? []), record]);
      continue;
    }
    // Only an explicit sign-up link can replace a homepage. A secondary
    // directory listing is another source, not a place to buy a ticket.
    if (first.register_url === first.url && event.register_url && event.register_url !== event.url
        && (DIRECTORIES.has(first.source) || POSTS.has(first.source))) first.register_url = event.register_url;
    const oldRegistration = first.register_url;
    if (event.source === "globalgamejam" && event.city && !first.online) {
      if (first.city !== event.city) first.lat = first.lon = first.address = first.venue = null;
      for (const field of ["city","region","region_name","address","venue"]) if (event[field]) first[field] = event[field];
      if (event.register_url !== event.url && (oldRegistration === first.url || linkKey(oldRegistration) === linkKey(event.url)))
        first.register_url = event.register_url;
    }
    if (sameHost(first, event)) match.series ??= event;
    const other = new Set([...(first.also_sources ?? []), event.source, event.via, ...(event.also_sources ?? [])]
      .filter(source => source && source !== first.source && source !== first.via));
    if (other.size) first.also_sources = [...other];
    for (const url of [oldRegistration, event.url, event.register_url, ...(event.also ?? [])]) {
      if (url && !linksOf(first).includes(pageKey(url))) first.also.push(url);
    }
    if (!first.start.includes("T") && event.start.includes("T") && event.date === first.date) first.start = event.start;
    if (first.end === first.date && first.start.includes("T")) first.end = null;
    mergeCall(first, event);
    const words = (field) => event.evidence?.[field] && { evidence: { ...first.evidence, [field]: event.evidence[field] } };
    for (const field of [...FILL, ...SAID]) {
      if (first[field] != null || event[field] == null) continue;
      if (field === "end" && ((event.end === first.date && first.start.includes("T")) || dayOf(event.end) < first.date)) continue;
      if (first.free && (field === "price_min" || field === "currency")) continue;
      Object.assign(first, { [field]: event[field] }, words(field));
    }
    // One listing that shows it is about technology is enough.
    if (!event.borderline) delete first.borderline;
    for (const field of ["topics", "keywords"]) first[field] = [...new Set([...first[field], ...event[field]])];
    if (event.socials) first.socials = { ...event.socials, ...first.socials };
    // A reviewed listing that a feed still carries was seen today, not only the day it was checked.
    if (!carried.has(event) && event.last_seen > first.last_seen) first.last_seen = event.last_seen;
    if (first.type === "event" && event.type !== "event") first.type = event.type;
    resize(first);
    if (!first.size && event.size) [first.size, first.size_basis] = [event.size, event.size_basis];
  }
  return out;
}

/** Still ahead, and with a real day: a date more than two years away ("10 May
 * 2030" for a group's chat) only keeps an entry open. */
export const upcoming = (event, today) => dayOf(event.end ?? event.start) >= today &&
  dayOf(event.start) <= `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`;

// A jam can be published by another organiser with the provincial capital
// as its city. Keep the official site for that occurrence through outages,
// without bringing back old ticket links, prices or availability.
function restoreJamVenue(event, prior, status) {
  if ((!status?.stale && !status?.warning) || !prior?.city || !prior.region ||
      event.type !== "hackathon" || event.online || prior.online || event.region !== prior.region ||
      event.date !== prior.date || !sameTime(event, prior) ||
      event.source === "globalgamejam" || event.also_sources?.includes("globalgamejam") ||
      (prior.source !== "globalgamejam" && !prior.also_sources?.includes("globalgamejam"))) return;
  const siteOf = e => [e.url, e.register_url, ...(e.also ?? [])]
    .find(url => /^https:\/\/globalgamejam\.org\/jam-sites\/\d{4}\/[\w-]+\/?$/.test(url));
  const site = siteOf(prior), current = siteOf(event);
  if (!site || (current && linkKey(current) !== linkKey(site))) return;
  if (event.city !== prior.city) {
    for (const key of ["city", "venue", "address", "lat", "lon"]) event[key] = prior[key] ?? null;
  }
  event.venue_last_seen = prior.venue_last_seen ?? prior.last_seen;
  event.also_sources = [...(event.also_sources ?? []), "globalgamejam"];
  if (!linksOf(event).includes(pageKey(site))) event.also.push(site);
}

/** A different provider can win the next crawl. Preserve existing bookmarks
 * only for unambiguous links, never across days or separate sessions. */
export function restoreIdentity(events, previous, today, report = {}) {
  const byId = new Map([...previous.flatMap((e) => (e.also_ids ?? []).map((id) => [id, e])), ...previous.map((e) => [e.id, e])]);
  const used = new Set(events.map((e) => e.id));
  const keys = (e) => linksOf(e).flatMap((url) => e.start.includes("T")
    ? [e.date + "/" + url, slot(e) + "/" + url] : [e.date + "/" + url]);
  const byLink = (list) => {
    const index = new Map();
    for (const e of list) for (const key of keys(e)) index.set(key, index.has(key) ? null : e);
    return index;
  };
  const old = byLink(previous), current = byLink(events);
  for (const event of events) {
    let prior = byId.get(event.id);
    // An identifier that led to another one goes on leading there.
    if (prior && prior.id !== event.id) {
      if (used.has(prior.id)) prior = undefined;
      else { used.delete(event.id); event.id = prior.id; used.add(prior.id); }
    }
    const candidates = new Set(keys(event).filter((k) => current.get(k) === event)
      .flatMap((k) => { const e = old.get(k); return e && (sameTime(e, event) || OCCURRENCE.test(k.slice(11))) ? [e] : []; }));
    if (!prior && candidates.size === 1) {
      const [match] = candidates;
      if (!used.has(match.id)) {
        prior = match;
        // The displaced provider ID may itself be a published bookmark.
        used.delete(event.id);
        event.id = match.id;
        used.add(match.id);
      }
    }
    restoreJamVenue(event, prior, report.globalgamejam);
    // Two formerly separate listings can become one. Keep both bookmarks
    // only when the old URLs identify this specific occurrence unambiguously.
    const aliases = new Set([...(prior?.also_ids ?? []), ...(event.also_ids ?? []).filter((id) => byId.has(id))]);
    if (prior) for (const match of candidates) {
      if (event.also?.some(url => linkKey(url) === linkKey(match.url))) aliases.add(match.id);
    }
    const available = [...aliases].filter(id => !used.has(id));
    if (available.length) {
      event.also_ids = available;
      for (const id of available) used.add(id);
    } else delete event.also_ids;
    event.first_seen = prior?.first_seen ?? today;
  }
}

async function previousIndex(out) {
  if (process.env.EVENTS_PREVIOUS_URL) {
    try {
      const index = await client({ interval: 0 }).json(process.env.EVENTS_PREVIOUS_URL);
      if (Array.isArray(index?.events)) return index;
    } catch { /* use the local copy if the public index is unavailable */ }
  }
  if (!existsSync(out)) return null;
  const index = JSON.parse(readFileSync(out, "utf8"));
  if (!Array.isArray(index?.events)) throw new Error(`Invalid index at ${out}`);
  return index;
}

const DIRECTORY = "https://directory.communitybuilders.dev/data/communities.json";
const daysBefore = (today, days) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
const errorMessage = (error) => String(error?.message ?? error).slice(0, 240);

/** Whether an event its source no longer lists still has a page that holds it: "seen", "gone", or "silent" when the page does not answer. */
async function pageOf(http, event) {
  if (switchedOff(new URL(event.url).hostname)) return "silent";
  try {
    return jsonLd(await http.text(event.url)).some((item) => /EventCancelled/i.test(item.eventStatus)) ? "gone" : "seen";
  } catch (error) {
    return error.status === 404 || error.status === 410 ? "gone" : "silent";
  }
}

/** A crawler can return records or { records, warning } after a partial read.
 * Only observations from this run get today's last_seen. A failed crawler
 * retains its own upcoming records (via can differ from the original source). */
async function readSource(name, source, http, now, today, previous, all) {
  // What a source has learnt to leave out does not stay from an earlier day.
  const prior = source.keepsEvent ? all.filter(source.keepsEvent) : all;
  const events = [], diagnostics = {};
  // The day of its last good reading, by any of the two of a day, for a source without one now (scripts/health.mjs).
  const before = previous?.sources?.[name], lastGood = before && { last_ok: before.last_ok ?? dayOf(previous.generated_at) };
  try {
    const result = await source.crawl(http, now, previous);
    const records = Array.isArray(result) ? result : result?.records;
    if (!Array.isArray(records)) throw new Error("Unrecognised source response");
    for (const raw of records) {
      try {
        const event = normalize(raw, diagnostics);
        if (!event || !upcoming(event, today) || source.keepsEvent?.(event) === false) continue;
        const seen = name === "reviewed" ? raw.verified : today;
        if (name === "reviewed" && (!dateTime(seen) || seen > today)) throw new Error("Invalid verification date");
        events.push({ ...event, via: name, last_seen: seen });
      } catch {
        diagnostics.invalid = (diagnostics.invalid ?? 0) + 1;
      }
    }
    if (diagnostics.invalid === records.length) throw new Error("No valid records");
    if (result.warning) diagnostics.warning = errorMessage(result.warning);
    if (!events.length && all.length >= 10) Object.assign(diagnostics, { warning: diagnostics.warning ?? "All upcoming listings disappeared" }, lastGood);
    const since = daysBefore(today, diagnostics.warning || diagnostics.invalid ? PARTIAL_DAYS : GRACE_DAYS);
    const occurrence = (e) => slot(e) + "/" + linkKey(e.url);
    const got = new Set(events.flatMap((e) => [e.id, occurrence(e)]));
    // A site that does not answer here says nothing of its events: they stay, whatever their last reading.
    const silent = (e) => http.failed?.has(new URL(e.url).host);
    // After days without an answer, a list that shows its events by turns would lose the ones whose
    // turn is not today: their pages say whether they are still on, and their days of grace start again.
    const recovered = previous?.sources?.[name]?.stale === true;
    const absent = source.complete && !diagnostics.warning && !diagnostics.invalid ? []
      : prior.filter((e) => !got.has(e.id) && !got.has(occurrence(e)) && (recovered || e.last_seen >= since || silent(e)));
    const pages = await Promise.all(absent.map((e) => pageOf(http, e)));
    const kept = absent.flatMap((e, i) => pages[i] === "gone" ? [] : [recovered && pages[i] === "seen" ? { ...e, last_seen: today } : e]);
    const report = { read: records.length, events: events.length, ...diagnostics, ...(kept.length ? { kept: kept.length } : {}) };
    if (name === "sarao" && result.pageIds) report.page_ids = result.pageIds;
    return { events, kept, report, groups: result.groups };
  } catch (error) {
    const report = { read: 0, events: prior.length, ...diagnostics, error: errorMessage(error), stale: true, ...lastGood };
    return { events: [], kept: prior, report };
  }
}

/** `directory` may be injected for tests. All consumers use one snapshot.
 * `readPages` asks the pages of events whose listing says nothing: only the daily run does. */
export async function build({ only = null, keepOthers = false, readPages = false, now = new Date(), previous = null,
  http = client({ closed: closedHosts(previous?.refusals), browserHosts: BROWSER_HOSTS }), sources = SOURCES, directory } = {}) {
  const today = dayOf(now.toISOString());
  if (previous) previous = allowedIndex(previous);
  const off = new Set(sourcesOff());
  const names = Object.keys(sources).filter((name) => !off.has(name) && (!only || only.includes(name)));
  if (only?.some((name) => !names.includes(name))) throw new Error("Unknown source in --only");
  // What came from a site that is no longer read leaves with it, unless it is
  // an open list that announces it. "conference-sites" reads the sites itself.
  const read = (e) => (DIRECTORIES.has(e.source) && e.source !== "conference-sites") || !UNREAD.has(new URL(e.url).host);
  const previousEvents = (previous?.events ?? []).filter((e) => upcoming(e, today) && read(e) && !isCourse(e) && !offTopic(e.title)).map((e) => ({ ...e, description: withoutContacts(e.description) }));
  let retained = previousEvents;
  if (previous?.version < 3) {
    // v2 missed locations[] in the directory. Re-read unlocated conferences
    // rather than retaining unverified foreign editions or renamed sites.
    retained = previousEvents.flatMap((e) => {
      if (e.source !== "conference-sites" || e.city || e.region) return [e];
      const region = conferenceRegion(e.url);
      return region ? [{ ...e, region, type: typeOf(e.title, "conference") }] : [];
    });
  }
  // Several crawlers need the same directory. Cache the promise (including a
  // rejection), not every response from the hundreds of hosts we visit.
  let snapshot;
  const shared = { ...http, json: (url, ...args) => {
    if (url !== DIRECTORY) return http.json(url, ...args);
    return snapshot ??= (async () => {
      const rows = directoryRows(directory ?? await http.json(DIRECTORY));
      if (!rows.length && directory == null) throw new Error("Empty community directory");
      return rows;
    })();
  } };
  const results = await Promise.all(names.map(async (name) => {
    const prior = retained.filter((e) => (e.via ?? e.source) === name);
    return readSource(name, sources[name], shared, now, today, previous, prior);
  }));
  const report = Object.fromEntries(names.map((name, i) => [name, results[i].report]));
  const old = results.flatMap((result) => result.kept);
  if (only && keepOthers) {
    for (const [name, status] of Object.entries(previous?.sources ?? {})) {
      if (!names.includes(name) && Object.hasOwn(sources, name)) report[name] = { ...status, stale: true, warning: "Not refreshed in this run" };
    }
    old.push(...previousEvents.filter((e) => !names.includes(e.via ?? e.source) && Object.hasOwn(sources, e.via ?? e.source)));
  }
  // An old high-priority listing should never hide today's dates, price or
  // availability. Copy carried records before enriching them.
  const carried = new Set(structuredClone(old));
  for (const event of carried) {
    event.city = canonicalCity(event.city);
    event.region = regionOf(event.city) ?? event.region;
    event.region_name = REGIONS[event.region] ?? null;
    if (previous?.rules !== RULES) reread(event);
  }
  const fresh = results.flatMap((result) => result.events).filter(e => !off.has(e.source));
  const platforms = platformCommunities(fresh);
  let events = dedupe([...fresh, ...carried], carried);
  restoreIdentity(events, previousEvents, today, report);
  // A link kept from an earlier day, such as a jam's own page, can show that two of today's listings are one.
  events = dedupe(events).sort((a, b) => a.date.localeCompare(b.date) || Date.parse(a.start) - Date.parse(b.start));
  await completeDeadlines(events, shared);
  const pages = await completeFromPages(events, shared, { previous: previousEvents, today, clip, ...(!readPages && { aDay: 0 }) });
  // Where Eventbrite refuses its listings, its pages are not asked either.
  const prices = await completePrices(events, shared, { previous: previousEvents, today, ...((!readPages || report.eventbrite?.error) && { aDay: 0 }) });
  events = events.filter((e) => !isCourse(e)); // some say so only on their page
  events.forEach(resize);

  let published, directoryError;
  try {
    published = corrected(publicCommunities(await shared.json(DIRECTORY)));
    if (!published.length && previous?.communities?.length) throw new Error("No usable community records");
  } catch (error) {
    published = (previous?.communities ?? []).filter((c) => !c.source || c.source === "communitybuilders");
    directoryError = errorMessage(error);
  }
  const groups = Object.assign({}, ...results.map((result) => result.groups));
  const linked = linkCommunities(events, [...published, ...listedGroups(published, groups, previous?.communities)], platforms, previous?.communities);
  const { communities, gone } = withLastMeeting(linked, { groups, gone: previous?.directory?.gone, events, pastEvents: previous?.events, previous: previous?.communities, today });
  const refusals = remember(previous?.refusals, http, today);
  // Re-evaluate after deduplication and enrichment. Never carry yesterday's approval forward.
  if (report.sarao) report.sarao.page_ids = events.filter(e => reviewedPage(e, report.sarao, today)).map(e => e.id);
  return {
    version: VERSION, rules: RULES, generated_at: now.toISOString(), notices: "https://github.com/pugarte7/spain-tech-events/blob/main/data/NOTICES.md", count: events.length,
    sources: report, ...(readPages && { pages, prices }),
    directory: { count: communities.length, ...(gone.length && { gone }), ...(directoryError ? { stale: true, error: directoryError } : {}) },
    ...(Object.keys(refusals).length ? { refusals } : {}), communities, events,
  };
}

/** A broken run must not replace the last usable index with a fresh timestamp. */
export function publicationError(index, previous) {
  if (!index.count) return "Empty index";
  if (!Object.entries(index.sources).some(([feed,s]) => feed !== "reviewed" && !s.stale && s.events > 0)) return "No events refreshed";
  const today = dayOf(index.generated_at);
  const expected = previous?.events.filter((e) => upcoming(e, today)).length ?? 0;
  if (expected >= 20 && index.count < expected / 4) return `Only ${index.count} events for ${expected} still upcoming`;
  return null;
}

// Show the operator which sources need attention, without inserting any
// upstream error text or URLs into GitHub's markup.
function writeSummary(index) {
  const lines = [
    "## Spain Tech Events",
    geographicSummary(index), "",
    `${index.count} events and ${index.communities.length} communities${index.directory.stale ? " (directory unavailable)" : ""}`,
    "", "| Source | Status | Read | Upcoming | Retained | Invalid |", "|---|---|---:|---:|---:|---:|",
  ];
  for (const [name, s] of Object.entries(index.sources)) {
    const status = s.stale ? "Stale" : s.warning || s.invalid ? "Partial" : "OK";
    lines.push(`| ${name} | ${status} | ${s.read} | ${s.stale ? 0 : s.events} | ${s.stale ? s.events : s.kept ?? 0} | ${s.invalid ?? 0} |`);
  }
  const refusing = Object.entries(index.refusals ?? {});
  if (refusing.length) lines.push("", "Sites that refuse us. After seven days they are not asked again until lib/refusals.mjs says that someone has looked:", "",
    ...refusing.map(([host, r]) => `- ${host.replace(/[^\w.:-]/g, "")}: ${r.status}, ${r.days} ${r.days === 1 ? "day" : "days"}`));
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null);
  const out = arg("--out") ?? "_site/api/v1/events.json";
  const only = arg("--only")?.split(",");
  const keepOthers = resolve(out) === resolve("data/events.json");
  const previous = await previousIndex(out);
  const index = await build({ only, keepOthers, previous, readPages: true });
  console.table(index.sources);
  console.log("Community directory", index.directory);
  if (process.env.GITHUB_STEP_SUMMARY) writeSummary(index);
  const issue = publicationError(index, only && !keepOthers ? null : previous);
  if (issue) {
    console.error(`${issue}. Nothing written.`);
    process.exit(1);
  }
  mkdirSync(dirname(out), { recursive: true });
  // Only rename after the whole index has been written. One entry per line.
  const temp = `${out}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(index).replace(/\{"id":/g, '\n{"id":') + "\n");
  renameSync(temp, out);
  console.log(`${index.count} events -> ${out}`);
  // The open browser holds this process past the end: let it go, and say
  // which hosts needed it. Without this, Actions waits for the browser.
  if (learnedBrowserHosts().length) console.log(`Read through Camoufox: ${learnedBrowserHosts().join(", ")}`);
  await shutdownBrowser();
}
