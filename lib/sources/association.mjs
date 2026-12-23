// Public calendars of trade associations and organisers. A territory-only
// announcement stays at region level until the venue is published.
import { canonicalCity, cityIn, dayOf, norm, regionOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { polite } from "../polite.mjs";
import { MONTHS } from "./confsites.mjs";

const AFE = "https://www.afe.es/es/";
const TECH_FAIR = /\b(?:integrated systems europe|edtech|elearning|ia|inteligencia artificial|artificial intelligence|ciberseguridad|cybersecurity|cloud|blockchain|big data|informatica|robotica|impresion 3d|fabricacion aditiva|4yfn|mwc|mobile world congress|talent arena|advanced factories|mindtech|bedigital|smart city|digital enterprise show|foodtech|videojuegos|startup|software|iot|tecnologias? de la informacion|transformacion digital|tecnologia e innovacion)\b/;
const iso = (d,m,y) => [y,String(m).padStart(2,"0"),String(d).padStart(2,"0")].join("-");

export function fairs(html) {
  if (!html.includes("evento-item-link")) throw new Error("Missing AFE listings");
  const events = [];
  for (const [, path, card] of html.matchAll(/<a\b[^>]*class="evento-item-link[^"]*"[^>]*href="(evento\/[\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const field = key => textOf(card.match(new RegExp('class="evento-item-' + key + '">(.*?)</span>', "s"))?.[1]);
    const title = field("titulo");
    if (!TECH_FAIR.test(norm(title)) || /cancelad[ao]|aplazad[ao]/i.test(title)) continue;
    let city = canonicalCity(field("ciudad").split(" (")[0]);
    // The Bilbao Exhibition Centre is in Barakaldo.
    if (city === "Bilbao" && /^(ADDIT3D|BeDIGITAL|weAR|Food 4 Future)\b/i.test(title)) city = "Barakaldo";
    if (city === "Barcelona" && /^4YFN\b/i.test(title)) city = "L'Hospitalet de Llobregat";
    const [start,end] = [...field("fecha").matchAll(/(\d\d?)\/(\d\d?)\/(20\d\d)/g)].map(([,d,m,y]) => iso(d,m,y));
    if (!start || !regionOf(city)) continue;
    events.push({ source:"afe", source_id:path, url:AFE + path, title, start, end, city, fallback_type:"conference", trusted:true });
  }
  return events;
}

export async function crawl(http, now = new Date()) {
  const year = dayOf(now.toISOString()).slice(0,4);
  return collect("afe", ["anyo-actual","anyo-proximo"], async (key, add) => {
    const html = await http.text(AFE + "eventos/" + key + "/");
    if (key === "anyo-proximo" && !html.includes(String(Number(year)+1))) return add([]);
    add(fairs(html));
  });
}

const ISMS = "https://ismsforum.com/";
export function regionalSecurity(html, url, year) {
  if (!html.includes("fechas previstas para " + year)) throw new Error("Missing ISMS calendar");
  const events = [];
  for (const [,day,month,raw] of html.matchAll(/<strong>\s*(\d{1,2}) de (\w+):\s*<\/strong>\s*([^<]+)<\/(?:div|li)>/gi)) {
    const title = textOf(raw), location = title.match(/Foro Regional ISMS Forum (.+)$/i)?.[1];
    // Their agenda includes Portugal, dates TBC and calls without a location.
    if (!location || !regionOf(location) || !MONTHS[month]) continue;
    events.push({ source:"ismsforum", source_id:year + "/" + location, url, title,
      start:iso(day, MONTHS[month], year), region_hint:location,
      organizer:"ISMS Forum", keywords:"ciberseguridad", trusted:true, fallback_type:"conference" });
  }
  return events;
}

// The events page adds the venue, the hours and the sign-up page once the
// date is near. Finished events share the page and carry past dates.
export function announcedSecurity(html, today) {
  if (!html.includes("events-search")) throw new Error("Missing ISMS events page");
  return html.split(/<article\b/).slice(1).flatMap((card) => {
    const url = card.match(/href="(https:\/\/ismsforum\.com\/eventos\/[\w-]+\/)"/)?.[1];
    const title = textOf(card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1]);
    const text = textOf(card);
    const [,day,month,year] = text.match(/(\d{1,2}) de (\w+) de (20\d\d)/) ?? [];
    const place = text.match(/Lugar (.+?) Ver evento/)?.[1];
    const city = cityIn(place);
    if (!url || !title || !MONTHS[month] || !city) return [];
    const date = iso(day, MONTHS[month], year);
    if (date < today) return [];
    const hours = text.match(/(\d{1,2}:\d\d) - (\d{1,2}:\d\d)/);
    const at = (i) => date + "T" + hours[i].padStart(5,"0") + ":00";
    return [{ source:"ismsforum", source_id:url, url, title, city, venue:place.replace(/ \([^)]*\)\.?$/, ""),
      start:hours ? at(1) : date, end:hours ? at(2) : null,
      organizer:"ISMS Forum", keywords:"ciberseguridad", trusted:true, fallback_type:"conference" }];
  });
}

export async function isms(http, now = new Date()) {
  const site = polite(http), today = dayOf(now.toISOString());
  const home = await site.text(ISMS);
  const links = [...home.matchAll(/href="(https:\/\/ismsforum\.com\/noticias\/[\w-]*agenda-de-eventos-[\w-]*para-(20\d\d)\/)"/g)];
  const calendars = [...new Map(links.map(([,url,year]) => [url,year]))].filter(([,year]) => year >= today.slice(0,4));
  const read = [
    async () => announcedSecurity(await site.text(ISMS + "eventos/"), today),
    ...calendars.map(([url,year]) => async () => regionalSecurity(await site.text(url),url,year)),
  ];
  const result = await collect("ismsforum", read, async (load, add) => add(await load()),
    calendars.length ? {} : { warning:"Missing ISMS schedule link" });
  // The announced page replaces the calendar row of that day and region, and
  // keeps its id so a saved link still resolves.
  const records = result.records ?? result;
  const key = (e) => e.start.slice(0,10) + regionOf(e.city, e.region_hint);
  const rows = new Map(records.filter(e => !e.city).map(e => [key(e),e]));
  const pages = records.filter(e => e.city).map(e => ({...e, source_id:rows.get(key(e))?.source_id ?? e.source_id}));
  const near = new Set(pages.map(key));
  const kept = [...pages, ...[...rows].filter(([k]) => !near.has(k)).map(([,e]) => e)];
  return result.warning ? { records:kept, warning:result.warning } : kept;
}

export function security(html) {
  if (!html.includes("block-time")) throw new Error("Missing Red Seguridad calendar");
  const events = [];
  for (const card of html.split('class="block-info"').slice(1)) {
    const start = card.match(/<time [^>]*datetime="(\d{4}-\d\d-\d\d)/)?.[1];
    const city = textOf(card.match(/class="block-location">([^<]+)<span[^>]*>\(España\)/)?.[1]);
    const [,url,title] = card.match(/<h2 class="block-title[^>]*><a href="(https:\/\/www\.redseguridad\.com\/agenda\/[^"]+)" title="([^"]+)"/) ?? [];
    if (!start || !city || !url) continue;
    events.push({ source:"redseguridad", source_id:url, title:textOf(title), url, city, start,
      keywords:"ciberseguridad", fallback_type:"conference", trusted:true });
  }
  return events;
}
