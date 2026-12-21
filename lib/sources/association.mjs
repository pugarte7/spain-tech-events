// Public calendars of trade associations and organisers. A territory-only
// announcement stays at region level until the venue is published.
import { canonicalCity, dayOf, norm, regionOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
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

const ISMS = "https://www.ismsforum.es/";
export function regionalSecurity(html, url, year) {
  if (!html.includes("fechas previstas para " + year)) throw new Error("Missing ISMS calendar");
  const events = [];
  for (const [,day,month,raw] of html.matchAll(/<strong>\s*(\d{1,2}) de (\w+):\s*<\/strong>\s*([^<]+)<\/div>/gi)) {
    const title = textOf(raw), location = title.match(/Foro Regional ISMS Forum (.+)$/i)?.[1];
    // Their agenda includes Portugal, dates TBC and calls without a location.
    if (!location || !regionOf(location) || !MONTHS[month]) continue;
    events.push({ source:"ismsforum", source_id:year + "/" + location, url, title,
      start:iso(day, MONTHS[month], year), region_hint:location,
      organizer:"ISMS Forum", keywords:"ciberseguridad", trusted:true, fallback_type:"conference" });
  }
  return events;
}

export async function isms(http, now = new Date()) {
  const home = await http.text(ISMS);
  const links = [...home.matchAll(/href="(https:\/\/www\.ismsforum\.es\/noticias\/\d+\/[\w-]*agenda-de-eventos-[\w-]*para-(20\d\d)\/)"/g)];
  const current = dayOf(now.toISOString()).slice(0,4);
  if (!links.length) throw new Error("Missing ISMS schedule link");
  const events = [];
  for (const [url,year] of new Map(links.map(([,url,year]) => [url,year])))
    if (year >= current) events.push(...regionalSecurity(await http.text(url),url,year));
  return events;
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
