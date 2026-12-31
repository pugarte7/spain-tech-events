// Agendas of public programmes, which reach smaller towns that have no group
// on the conference platforms.
import { cityIn, dayOf, norm, regionOf } from "../classify.mjs";
import { textOf } from "../html.mjs";
import { pages } from "../pages.mjs";
import { MONTHS, nextEdition } from "./confsites.mjs";

const pad = n => String(n).padStart(2, "0");
const cards = html => [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map(m => m[1]);
const more = html => /rel="next"|pager__item--next/i.test(html);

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

/** A round of contacts between small businesses, named only after its town ("Networking Granada"). */
export const keepsAcelera = ({ title }) => !regionOf(title.match(/^networking (?:en )?(.+)$/i)?.[1]);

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
