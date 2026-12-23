// Organisers that sell their tickets on Eventbrite and also publish the dates
// on their own site. Reading that site is what keeps their events here.
import { cityIn, clockIn, dayOf, norm } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { jsonLd } from "../http.mjs";
import { dates, relevant } from "./agendas.mjs";

const need = (found, what) => { if (!found?.length) throw new Error(`Missing ${what}`); return found; };

/** Bitcanario, Bitcoin in the Canaries: its walks are left out. */
export function bitcanario(html) {
  return need([...html.matchAll(/<li class="ev-ssr"><time datetime="([^"]+)">[\s\S]*?<strong>([\s\S]*?)<\/strong>\s*<span>([\s\S]*?)<\/span>/g)], "Bitcanario agenda")
    .filter(([, , name]) => !/\b(?:walk|paseo)\b/i.test(name)).map(([, start, name, place]) => {
      const where = textOf(place), city = /Las Palmas/.test(where) ? "Las Palmas" : cityIn(where);
      return { title:`Bitcanario · ${textOf(name)}`, start:clockIn(start, "Atlantic/Canary"), timezone:"Atlantic/Canary", city, venue:where.split(",")[0],
        region_hint:"CN", organizer:"Bitcanario", keywords:"bitcoin lightning", fallback_type:/taller/i.test(name) ? "workshop" : "meetup" };
    });
}

/** ULab's next events, each on its own page. */
export const ulabLinks = (html) => {
  if (!html.includes("ulab-ev-lista")) throw new Error("Missing ULab agenda");
  return [...new Set([...html.matchAll(/class="ulab-ev" href="(\/evento\/[\w-]+\/)"/g)].map(([, path]) => `https://ulab.es${path}`))];
};
export function ulab(html) {
  const event = jsonLd(html).find((n) => n["@type"] === "Event");
  if (!event) throw new Error("Missing ULab event");
  if (/Cancelled|Postponed/.test(event.eventStatus) || !relevant(event.name)) return [];
  return [{ title:textOf(event.name), start:event.startDate, end:event.endDate, url:event.url, city:"Alicante", venue:"ULab", address:event.location?.address?.streetAddress,
    organizer:"ULab", description:textOf(event.description), free:event.offers?.price === 0 || null }];
}

/** The table of InnoDays: subject, day and place. A month alone is not a date. */
export function innodays(html) {
  const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => textOf(cell)));
  return need(rows.filter((r) => r.length >= 3), "InnoDays table").flatMap(([subject, when, place]) => {
    const [start] = dates(when) ?? [];
    return start ? [{ title:`InnoDay madri+d: ${subject}`, start, city:"Madrid", venue:/Fundación madri\+d/.test(place) ? "Fundación madri+d" : null,
      organizer:"Fundación para el Conocimiento madri+d", keywords:"startups emprendimiento innovación" }] : [];
  });
}

/** Mallorca Minds runs circles on several subjects; only the technical ones. */
export function mallorcaMinds(html) {
  const rows = JSON.parse(html.match(/id="format-event-data">([\s\S]*?)<\/script>/)?.[1] ?? "null");
  return need(rows, "Mallorca Minds calendar").filter((e) => e.published && relevant(e.title)).map((e) => ({ title:e.title, start:`${e.date}T${e.startTime}`, end:`${e.endDate ?? e.date}T${e.endTime}`,
    url:`https://www.mallorcaminds.com/${e.informationLink}`, city:"Palma", venue:e.venue, organizer:"Mallorca Minds", description:e.details, fallback_type:"meetup" }));
}

/** SEOFOMO's list of SEO and AI search events all over the world. */
export function seofomo(html) {
  return need(html.split('<li class="event').slice(1), "SEOFOMO events").flatMap((card) => {
    const [, link, name] = card.match(/href="([^"]+)"[^>]*class="event-title"[^>]*>([\s\S]*?)<\/a>/) ?? [];
    const place = textOf(card.match(/class="location">([^<]*)/)?.[1]), start = card.match(/class="date">(\d{4}-\d\d-\d\d)</)?.[1];
    if (!name || !start || !/, Spain$/.test(place)) return [];
    const price = textOf(card.match(/class="price">([^<]*)/)?.[1]), euros = Number(price.match(/€\s*(\d+)/)?.[1]) || null;
    return [{ title:textOf(name), start, url:/eventbrite\./.test(link) ? "https://hub.seofomo.co/meetups/" : link, city:cityIn(place), keywords:"SEO AI search marketing",
      free:/^free$/i.test(price) || null, price_min:euros, currency:euros && "EUR", fallback_type:/meetup/i.test(name) ? "meetup" : "conference" }];
  });
}

/** Day Consulting keeps the dates of its ISTQB courses in the page's script. */
export function istqb(html) {
  const course = html.match(/"foundation":(\{"e":[\s\S]*?\]\]\}\})/)?.[1];
  const { e:name, p:price, s:cities } = JSON.parse(course ?? "{}");
  return need(Object.entries(cities ?? {}), "ISTQB calendar").flatMap(([city, turns]) => turns.map(([start, end]) => ({ title:`${name} Training in ${city}`, start, end, city,
    organizer:"Day Consulting", price_min:price, currency:"EUR", free:false, training:true, keywords:"testing QA certificación", fallback_type:"workshop",
    description:`Official ${name} training course in ${city}, in English. Exam included.` })));
}

const PAGES = [
  ["https://bitcanario.com/eventos/", bitcanario],
  ["https://madrimasd.org/innodays-madrid", innodays],
  ["https://www.mallorcaminds.com/", mallorcaMinds],
  ["https://hub.seofomo.co/events/", seofomo],
  ["https://dayconsulting.es/istqb-foundation-training-madrid", istqb],
];

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const record = (url) => (e) => ({ fallback_type:"talk", ...e, url:e.url ?? url, source:"ownpages", source_id:`${e.url ?? url}|${norm(e.title)}|${e.start.slice(0, 10)}`, country:"ES", trusted:true });
  const coming = (e) => (e.end ?? e.start).slice(0, 10) >= today;
  return collect("own pages", [...PAGES, ["https://ulab.es/eventos/"]], async ([url, read], add) => {
    const html = await http.text(url);
    if (read) return add(read(html).filter(coming).map(record(url)));
    for (const link of ulabLinks(html).slice(0, 20)) add(ulab(await http.text(link)).filter(coming).map(record(link)));
  }, { separateHosts:true });
}
