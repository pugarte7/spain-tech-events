// Universities and foundations that publish their agenda with Symposium. Each
// portal has a public calendar of at most 50 events, so the busy ones also
// need the computing category. Only tech titles are kept, and each one is then
// read on its own page, where the place and time zone are written in full.
import { cityIn, dayOf, norm, regionOf } from "../classify.mjs";
import { municipality, provinceOf } from "../../api/_municipalities.js";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { jsonLd } from "../http.mjs";
import { entries } from "../ical.mjs";
import { polite } from "../polite.mjs";

// [host, region, city]. The city is there only when every campus is in it.
export const PORTALS = [
  ["eventos.uclm.es", "CM"], ["eventos.unex.es", "EX"], ["eventos.uco.es", "AN"], ["eventos.uhu.es", "AN", "Huelva"],
  ["eventos.uca.es", "AN"], ["eventos.ujaen.es", "AN"], ["eventos.uma.es", "AN", "Málaga"], ["eventos.us.es", "AN", "Sevilla"],
  ["eventos.upo.es", "AN"], ["eventos.uloyola.es", "AN"], ["eventos.unizar.es", "AR"], ["eventos.uva.es", "CL"],
  ["eventum.usal.es", "CL"], ["eventos.upsa.es", "CL"], ["eventos.um.es", "MU"], ["eventos.upct.es", "MU", "Cartagena"],
  ["eventos.ucam.edu", "MU"], ["eventos.murcia.es", "MU", "Murcia"], ["eventos.ull.es", "CN"], ["agenda.uib.es", "IB"],
  ["esdeveniments.uv.es", "VC"], ["eventos.adeit.es", "VC", "Valencia"], ["esdeveniments.udg.edu", "CT", "Girona"],
  ["agenda.tecnocampus.cat", "CT", "Mataró"], ["esdeveniments.upc.edu", "CT"], ["eventum.upf.edu", "CT", "Barcelona"],
  ["actes.ub.edu", "CT"], ["symposium.uoc.edu", "CT"], ["actes.iec.cat", "CT", "Barcelona"], ["eventos.uah.es", "MD"],
  ["eventos.uam.es", "MD", "Madrid"], ["eventos.uc3m.es", "MD"], ["eventos.ucm.es", "MD"], ["eventos.upm.es", "MD"],
  ["eventos.urjc.es", "MD"], ["eventos.comillas.edu", "MD", "Madrid"], ["actos.nebrija.es", "MD", "Madrid"],
  ["agenda.madrimasd.org", "MD"],
];
// Hosts whose next 50 events cover only a few weeks.
const BUSY = new Set(["eventos.uclm.es", "eventos.ucm.es", "eventos.uc3m.es", "eventos.upm.es", "eventos.uco.es"]);
const LANES = 3;
const NEXT = "/ics/location/espana/lo-1.ics";
const COMPUTING = "/ics/category/13/1001/informatica-y-telecomunicaciones-general.ics";

const TECH = /inteligencia artificial|intel·lig[eè]ncia artificial|artificial intelligence|(machine|deep) learning|ciencia de datos|data (science|storytelling)|an[aá]lisis de datos|big ?data|inform[aàá]tic(a|as|o|os|s)?\b|computer (science|graphics|vision)|programador|programaci[oó]n? (en|web|d.aplicacions)|rob[oòó]tic|cib[eè]rseg|cybersec|hacka?t[oh]|datath?[oó]n|start-?ups?\b|software|algor[ií]tm|computaci[oó]n?\b|(gemelos|bessons) digital|digital twin|protecci[oó]n de datos|c[oó]digo abierto|open source|sig lliure|videojue?[gc]|game jam|blockchain|tech labs|electr[oó]nica|(ingenier[ií]a de control|autom[aá]tica\b)|automatizaci[oó]n de tareas|noves tecnologies|desarrollo web|metaverso|realidad virtual|semiconductor|matlab|mathworks|innobar|edih\b/i;
const WORDS = /(^|[^\p{L}\p{N}])(IA|AI|NLP|LLMs?|C\+\+|Python|HPC|[56]G|STEM|IoT|Blender|Arduino|DevFest|ChatGPT|EmpleaTECH|en R)(?![\p{L}\p{N}])/u;
// Staff and doctoral training, open days, subjects that only borrow a word, and
// the Balearic olympiad, which competitions.mjs reads on its own site.
const OTHER = /doctorad|\bAF\d{3}|puertas abiertas|portes obertes|docencia|innovaci[oó]n (docente|educativa)|escritura cient|publicitari|qu[ií]mic|ajedrez|orientaci[oó]n? profesional|inscripci[oó]n (de )?empresas|defensa de (la )?tesis|cancelad[oa]|cancel·lad|aplazad[oa]|ajornad[oa]|^olimp[ií]ades d'inform/i;
const CONTEST = /olimp[ií]ad|gymkana|concurso|competici[oó]n?|\bctf\b/i;

export const wanted = title => (TECH.test(title) || WORDS.test(title)) && !OTHER.test(title);
const days = (start, end) => (Date.parse(dayOf(end ?? start)) - Date.parse(dayOf(start))) / 86_400_000;

/** Upcoming tech entries of one calendar. Term-long courses are not events, and
 * a contest "from the 1st to the 28th" is waiting for its real day. */
export function listed(ics, today) {
  return entries(ics).flatMap(({ field, start, end }) => {
    const title = textOf(field("SUMMARY") ?? "");
    const id = field("DESCRIPTION")?.match(/event_detail\/(\d+)/)?.[1];
    if (!id || !wanted(title) || dayOf(end ?? start) < today || days(start, end) > (CONTEST.test(title) ? 14 : 31)) return [];
    return [{ id, title, start, end, place:textOf(field("LOCATION") ?? "") }];
  });
}

// "Calle del Carme, 47, 08001 Barcelona, Barcelona, Espanya": the town is the
// last part, unless that part is the province of the town before it.
export function townOf(place, region) {
  const parts = place.split(",").map(p => p.trim().replace(/^\d{5}\s+/, "")).filter(p => p && !/^(espa[nñ]a|espanya|spain)\b/i.test(p));
  const last = parts.at(-1), before = parts.at(-2);
  const town = name => name && municipality(name, region);
  const province = last && provinceOf(last);
  if (province && town(before)?.province === province) return town(before).name;
  if (parts.length > 1 && town(last)) return town(last).name;
  // The name of a university is not the town of the campus.
  return cityIn(place.replace(/[Uu]niversi(dad|tat|ty)( \p{Lu}[\p{L}]+| [IVX]+)* (de|of) (la )?\p{Lu}[\p{L}-]+( de \p{Lu}\p{L}+)?/gu, " "));
}

// A short notice has no structured data, only what the calendar already said.
function notice(html, entry) {
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!url || !html.includes("ag_event")) return null;
  return { name:entry.title, url, startDate:entry.start, endDate:entry.end, location:{ name:entry.place },
    description:html.match(/<li class="ag_description">([\s\S]*?)<\/li>/)?.[1] };
}

export function detail(html, [host, region, home], entry) {
  const event = jsonLd(html).find(node => node["@type"] === "Event") ?? notice(html, entry);
  if (!event?.name || !event.startDate) throw new Error(`Missing ${host} event`);
  const place = textOf(event.location?.name ?? ""), written = textOf(event.location?.address?.addressLocality ?? "");
  // Talks offered to schools, which choose the day and the place.
  if (/^centros? educativos?$/i.test(place)) return null;
  if (event.eventStatus && /cancel|postpone/i.test(event.eventStatus)) return null;
  const online = /Online/.test(event.eventAttendanceMode ?? "") || /^(zoom|teams|online|en l[ií]nea|curso en l[ií]nea|virtual)\b/i.test(place);
  // One contest held at several campuses at once.
  const several = /simult[aá]ne/i.test(written) ? written.split(/,| y | i /).map(cityIn).filter(Boolean) : [];
  const city = online ? null : townOf(place, region) ?? home ?? null;
  const offer = [event.offers ?? []].flat()[0];
  const title = textOf(event.name).replace(/\s+-\s+(enviament de propostes|env[ií]o de propuestas).*$/i, "");
  return {
    source:"symposium", source_id:`${host}:${entry.id}`,
    title, url:event.url, register_url:offer?.url ?? null, start:event.startDate, end:event.endDate ?? null, timezone:region === "CN" ? "Atlantic/Canary" : "Europe/Madrid",
    ...(several.length > 1 ? { cities:several } : { city }), region_hint:online ? null : regionOf(city) ?? region,
    place_text:place, venue:online ? null : place || null, online, country:"ES",
    organizer:textOf(event.organizer?.name ?? "") || null,
    description:textOf(String(event.description ?? "").replace(/\(\/getFiles[^)]*\)/g, "").replace(/<!--[\s\S]*?-->/g, "")),
    free:event.isAccessibleForFree === true || offer?.price === 0 ? true : null,
    price_min:offer?.price > 0 ? Number(offer.price) : null, currency:offer?.priceCurrency ?? null,
    fallback_type:CONTEST.test(title) ? "competition" : "event", trusted:true,
  };
}

// The regional network repeats what the universities announce themselves.
export function unique(events) {
  const seen = new Map();
  for (const event of events) {
    const key = [Date.parse(event.start), norm(event.title).split(/[^a-z0-9]+/).slice(0, 2).join(" ")].join();
    if (!seen.has(key)) seen.set(key, event);
  }
  return [...seen.values()];
}

export async function crawl(http, now) {
  const today = dayOf(now), web = polite(http);
  const read = portal => collect(portal[0], [portal], async (target, add) => {
    const [host] = target;
    const found = new Map();
    for (const path of BUSY.has(host) ? [NEXT, COMPUTING] : [NEXT])
      for (const entry of listed(await web.text(`https://${host}${path}`), today)) found.set(entry.id, entry);
    const events = [];
    let missing;
    for (const entry of found.values()) {
      try { events.push(detail(await web.text(`https://${host}/${entry.id}`), target, entry)); }
      catch (error) { missing ??= error; }
    }
    add(events.filter(Boolean));
    if (missing) throw missing;
  });
  // The client spaces requests by host name, but these 38 names share three
  // servers: read three portals at a time, never all of them at once.
  const results = [], queue = [...PORTALS.entries()];
  await Promise.all(Array.from({ length:LANES }, async () => {
    for (let next; (next = queue.shift());)
      [results[next[0]]] = await Promise.allSettled([read(next[1])]);
  }));
  const portals = results.filter(r => r.status === "fulfilled").map(r => r.value);
  const failed = results.flatMap((r, i) => r.status === "rejected" ? [`${PORTALS[i][0]}: ${r.reason?.message}`] : []);
  if (!portals.length) throw new Error(`Symposium: ${failed[0]}`);
  const warnings = [...failed, ...portals.flatMap(r => r.warning ?? [])];
  const records = unique(portals.flatMap(r => Array.isArray(r) ? r : r.records));
  return warnings.length ? { records, warning:`Symposium: ${warnings.length} portals failed (${warnings[0]})` } : records;
}
