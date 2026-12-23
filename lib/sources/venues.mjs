// The public calendars of the big trade fair venues. They list everything held
// there, so only the titles that say tech are kept.
import { dayOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { jsonLd } from "../http.mjs";
import { textOf } from "../html.mjs";
import { polite } from "../polite.mjs";

const TECH = /tech\b|t[eè]cnol[oò]g|technolog|digital|\bdata\b|\b(IA|AI|IoT|XR|VR|AR|3D|LAN)\b|c[yi]ber|robot|automati[oz]|advanced (manufacturing|machine)|smart|mobility|movilidad|start-?ups?\b|software|\bgames?\b|gaming|gamergy|videojueg|e-?sports?\b|blockchain|bitcoin|cloud|electr[oó]nica|semiconduct|quantum|cu[aá]ntic|dron|\buav|encounter|e-?commerce|e-?show|shoptalk|matelec|aotec|greencities|transfiere|wordcamp|developers?\b|simo\b/i;
// The same words in fairs about something else, and the EdTech Congress, which
// the AFE calendar lists under its usual name.
const OTHER = /steel|tattoo|vending|tecnolog[ií]as? (de la |del )?(carne|vino|biomasa)|recycl|car(avan|ne)|ocasi[oó]n|games of|board games?|juegos de mesa|cancelad|ajornad|aplazad|edtech congress & spark/i;
export const wanted = title => TECH.test(title) && !OTHER.test(title);

const day = text => text?.match(/^(\d\d)\/(\d\d)\/(20\d\d)$/)?.slice(1).reverse().join("-");

/** Fira de Barcelona's home page: every fair, with the link to its own site. */
export function fira(html) {
  const cards = html.split(/<div class="elementor-repeater-item-/).slice(1);
  return cards.flatMap(card => {
    const field = name => textOf(card.match(new RegExp(`class="elementor-slide-${name}"[^>]*>([\\s\\S]*?)<`))?.[1]);
    const title = field("heading"), start = day(field("dates__start")), hall = field("building");
    // Gran Via is across the municipal border, in L'Hospitalet, but every other
    // calendar files its fairs under Barcelona, and so do the organisers.
    if (!title || !start || !/Montju|Gran Via/i.test(hall)) return [];
    return [{ title, start, end:day(field("dates__end")) ?? start, city:"Barcelona", venue:`Fira de Barcelona · ${hall}`,
      url:card.match(/<a href="(https?:[^"]+)"/)?.[1] ?? "https://www.firabarcelona.com/" }];
  });
}

const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** Bilbao Exhibition Centre writes "22 Jul - 25 Jul" and keeps the year apart,
 * in the month the card is filed under ("072027"). Both must agree. */
export function bec(html) {
  const cards = html.split(/<div class="one_third\s/).slice(1);
  return cards.flatMap(card => {
    const [, month, year] = card.match(/^[^"]*?\b(\d\d)(20\d\d)\b/) ?? [];
    const dates = textOf(card.match(/<h2>([\s\S]*?)<\/h2>/)?.[1]).toLowerCase().match(/(\d\d) (\p{L}{3})/gu)?.map(d => d.split(" "));
    const link = card.match(/<a class="linkevento"\s+href="([^"]+)"\s*>([\s\S]*?)<\/a>/);
    if (!year || !dates?.length || !link || SHORT.indexOf(dates[0][1]) + 1 !== Number(month)) return [];
    const at = ([d, m], y) => `${y}-${String(SHORT.indexOf(m) + 1).padStart(2, "0")}-${d}`;
    const start = at(dates[0], year), last = dates.at(-1);
    const end = at(last, SHORT.indexOf(last[1]) + 1 < Number(month) ? Number(year) + 1 : year);
    return [{ title:textOf(link[2]), start, end, city:"Barakaldo", venue:"Bilbao Exhibition Centre", url:link[1] }];
  });
}

/** Venues that publish with The Events Calendar. */
export const tribe = (city, venue) => json => {
  if (!Array.isArray(json?.events)) throw new Error(`Missing ${venue} calendar`);
  return json.events.map(e => ({ title:textOf(e.title), start:e.start_date?.slice(0, 10), end:e.end_date?.slice(0, 10), city, venue,
    // Some organisers leave out the protocol.
    url:e.website ? e.website.replace(/^(?!https?:)/, "https://") : e.url }));
};

/** IFEMA's technology calendar carries schema.org data for each fair. */
export const ifema = html => jsonLd(html).filter(e => e.startDate && e.name && /Madrid/.test(JSON.stringify(e.location) ?? "")).map(e => ({
  title:textOf(e.name), start:e.startDate.slice(0, 10), end:e.endDate?.slice(0, 10), city:"Madrid", venue:"IFEMA",
  url:typeof e.url === "string" ? new URL(e.url, "https://www.ifema.es/").href : null }));

const api = (host, today) => `https://${host}/wp-json/tribe/events/v1/events?per_page=50&start_date=${today}`;
export const VENUES = [
  ["https://www.firabarcelona.com/", fira],
  ["https://bilbaoexhibitioncentre.com/evento/calendario-de-eventos/", bec],
  ["https://www.ifema.es/calendario/tecnologia", ifema],
  [today => api("fycma.com", today), tribe("Málaga", "FYCMA"), true],
  [today => api("www.palcongres-vlc.com", today), tribe("Valencia", "Palacio de Congresos de Valencia"), true],
];

export async function crawl(http, now = new Date()) {
  const web = polite(http), today = dayOf(now.toISOString());
  return collect("venues", VENUES, async ([address, parse, json], add) => {
    const page = typeof address === "function" ? address(today) : address;
    const listed = parse(json ? await web.json(page) : await web.text(page));
    // An empty calendar in one of these venues means the page has changed.
    if (!listed.length) throw new Error(`Missing ${new URL(page).host} calendar`);
    add(listed.filter(e => e.start && e.url && (e.end ?? e.start) >= today && wanted(e.title)).map(e => ({
      ...e, source:"venues", source_id:`${new URL(page).host}:${e.title}:${e.start.slice(0, 4)}`, country:"ES", organizer:null, trusted:true, fallback_type:"conference" })));
  }, { separateHosts:true });
}
