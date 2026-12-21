// Public training calendars often reach smaller towns that have no group
// on the conference platforms. Keep dated sessions, not self-paced courses.
import { cityIn, dayOf, norm, regionOf } from "../classify.mjs";
import { textOf } from "../html.mjs";
import { enrich, pages } from "../pages.mjs";
import { municipality } from "../../api/_municipalities.js";
import { MONTHS, nextEdition } from "./confsites.mjs";

const pad = n => String(n).padStart(2, "0");
const cards = html => [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map(m => m[1]);
const more = html => /rel="next"|pager__item--next/i.test(html);

const MONTH = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
export function cemit(html) {
  if (!html.includes("activity-name") && !/0 actividades/i.test(html)) throw new Error("Missing CeMIT calendar");
  const events = [];
  for (const card of html.split('class="activity"').slice(1)) {
    const link = card.match(/href="(\/es\/formacion\/formacion-presencial\/\d+)">([\s\S]*?)<\/a>/);
    if (!link || !card.includes('class="activity-modality">Presencial')) continue;
    const title = textOf(link[2]);
    if (!/\b(ia|inteli[gx]encia artificial|ciberseguridade?|robotica|scratch|programacion|videoxogos?|videojuegos?|python|impresion 3d|arduino|wordpress|chatgpt|linux|desenvolvemento web|realidade? virtual|big data|domotica)\b/.test(norm(title))) continue;
    const field = name => textOf(card.match(new RegExp('class="' + name + '">([^<]+)'))?.[1]);
    const centre = field("center"), province = field("location");
    const place = centre.split(/ - | \(| \d/)[0];
    const town = municipality(place,"GA");
    const month = MONTH.indexOf(norm(field("activity-date-month")).slice(0,3)) + 1;
    const year = field("activity-date-year"), day = field("activity-date-day");
    if (!month || !day || !/^\d\d$/.test(year)) continue;
    events.push({ source:"cemit", source_id:link[1], url:"https://cemit.xunta.gal" + link[1], title,
      city:town?.province === province ? place : null, region_hint:"GA", venue:centre,
      organizer:"CeMIT · Xunta de Galicia", start:["20" + year,pad(month),pad(day)].join("-"),
      capacity:Number(field("seats")) || null, trusted:true, fallback_type:"workshop" });
  }
  return {events, more:more(html)};
}

// Use the schedule on the course page only when the first day is the one
// shown in the calendar. Do not retain instructors or registration details.
export function cemitDetails(event, html) {
  const text = textOf(html);
  const dates = text.match(/(\d\d?) (\w{3}) - (\d\d?) (\w{3}) [^]{1,80}?Horario (\d\d:\d\d)\s*-\s*(\d\d:\d\d)/);
  const month = m => MONTH.indexOf(norm(m)) + 1;
  if (!dates || !month(dates[4]) || event.start.slice(5) !== pad(month(dates[2])) + "-" + pad(dates[1])) return {};
  const year = Number(event.start.slice(0,4)) + (month(dates[4]) < month(dates[2]) ? 1 : 0);
  const end = [year,pad(month(dates[4])),pad(dates[3])].join("-");
  const available = text.match(/Plazas libres (\d+)/)?.[1];
  const booked = text.match(/Inscripciones (\d+)/)?.[1];
  const spots = available ? Number(available) : booked && event.capacity ? Math.max(0,event.capacity - Number(booked)) : null;
  const restricted = /Edad m[aá]x\.? \d+/.test(text);
  return { start:event.start + "T" + dates[5] + ":00", end:end + "T" + dates[6] + ":00",
    spots_left:spots, registration:spots === 0 ? "full" : restricted ? "restricted" : null };
}

export async function galicia(http, now) {
  const result = await agenda("https://cemit.xunta.gal/es/formacion/formacion-presencial?items=130", cemit).crawl(http,now);
  return enrich(result, async event => Object.assign(event,cemitDetails(event,await http.text(event.url))));
}

export function cyl(html) {
  if (!html.includes("card--course") && !html.includes("field_date_range")) throw new Error("Missing CyL calendar");
  const events = [];
  for (const card of cards(html)) {
    const link = card.match(/href="(\/curso\/[\w%-]+)"[^>]*>(.*?)<\/a>/s);
    const centre = textOf(card.match(/field--name-field-reference-center[^>]*>(.*?)<\/div>/s)?.[1]);
    const city = /^Centro |^Biblioteca |^Espacio /i.test(centre) ? cityIn(centre) : centre.split(" (")[0].trim();
    const [start,end] = [...card.matchAll(/<time datetime="(\d{4}-\d\d-\d\d)/g)].map(m => m[1]);
    if (!link || !city || !start) continue;
    const title = textOf(link[2]);
    // Exclude general digital literacy, office administration and social media.
    if (!/\b(ia|inteligencia artificial|ciberseguridad|robotica|scratch|programacion|videojuegos?|python|impresion 3d|arduino|wordpress|chatgpt|linux|desarrollo web|micro:bit|power bi|big data|domotica)\b/.test(norm(title))) continue;
    events.push({ source:"cyldigital", source_id:link[1], url:"https://www.cyldigital.es" + link[1], title, city, region_hint:"CL",
      venue:centre, organizer:"CyL Digital", start, end, trusted:true, fallback_type:"workshop" });
  }
  return {events, more:more(html)};
}

export function acelera(html) {
  if (!html.includes("node--type-event") && !html.includes("activity_event_date")) throw new Error("Missing Acelera agenda");
  const events = [];
  for (const card of cards(html)) {
    const path = card.match(/href="(\/novedades\/evento\/[\w%-]+)"/)?.[1];
    const title = textOf(card.match(/field--name-title[^>]*>(.*?)<\/span>/s)?.[1]);
    const part = key => textOf(card.match(new RegExp('class="' + key + '">([^<]+)'))?.[1]);
    const field = key => textOf(card.match(new RegExp('field--name-field-' + key + '[^>]*>.*?class="field__item">(.*?)</div>', 's'))?.[1]);
    const year = part("year"), month = MONTHS[norm(part("month"))], day = part("day");
    if (!path || !title || !month || !day || !year || /aplazad[ao]|cancelad[ao]/i.test(title)) continue;
    const date = [year,pad(month),pad(day)].join("-");
    const online = /^(online|en l[ií]nea|virtual)$/i.test(field("event-format"));
    const location = title.match(/\(([^()]+)\)\s*$/)?.[1];
    const city = online ? null : regionOf(location) ? location : cityIn(title);
    const times = field("schedule").match(/^(\d{1,2}:\d\d)\s*(?:a|[-–])\s*(\d{1,2}:\d\d)/);
    const time = i => date + "T" + times[i].padStart(5,"0") + ":00";
    events.push({ source:"acelerapyme", source_id:path, url:"https://www.acelerapyme.gob.es" + path, title, online, city,
      organizer:field("organized-by") || "Acelera pyme", start:times ? time(1) : date, end:times ? time(2) : null,
      timezone:regionOf(city) === "CN" ? "Atlantic/Canary" : "Europe/Madrid", fallback_type:"talk" });
  }
  return {events, more:more(html)};
}

export function one(html, today) {
  if (!html.includes("node--type-event")) throw new Error("Missing ONE agenda");
  const events = [];
  let previous = false;
  for (const card of cards(html)) {
    const path = card.match(/href="(\/es\/agenda\/[\w%-]+)"/)?.[1];
    const title = textOf(card.match(/<h3[^>]*field--name-title[^>]*>(.*?)<\/h3>/s)?.[1]);
    const [province] = textOf(card.match(/field--name-field-location-province[^>]*>(.*?)<\/div>/s)?.[1]).split("/");
    const stamp = textOf(card.match(/field--name-field-date [^>]*>(.*?)<\/div>/s)?.[1]);
    const dates = nextEdition(stamp,today);
    const known = nextEdition(stamp, (Number(today.slice(0,4))-1) + "-01-01");
    if (known && known[1] < today) previous = true;
    // ONE also advertises foreign missions. Require a Spanish province.
    if (!path || !title || !dates || !province || !regionOf(province)) continue;
    events.push({ source:"one", source_id:path, title, url:"https://one.gob.es" + path,
      city:cityIn(title), region_hint:province, place_text:province, start:dates[0], end:dates[1],
      keywords:"startups", fallback_type:"conference", trusted:true });
  }
  return {events, more:!previous && more(html)};
}

// These Drupal calendars number pages from zero. The first page may also
// duplicate a card in the featured section. pages() de-duplicates by id.
export const agenda = (url, parse, limit) => ({
  crawl: (http, now = new Date()) => pages(url, async page =>
    parse(await http.text(url + (page > 1 ? (url.includes("?") ? "&" : "?") + "page=" + (page-1) : "")), dayOf(now.toISOString())), limit),
});
