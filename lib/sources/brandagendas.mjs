// Vendor and organiser communities that publish their own agenda, each on one
// site: Odoo, Global AI Community, Linux Foundation groups (CNCF moved there
// from Bevy), AI Tinkerers, Runroom and Itnig. Most carry schema.org events.
// Hosts and speakers are people, so an organiser is only kept when the page
// says it is an organisation.
import { cityIn } from "../classify.mjs";
import { collect, inSpain } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { jsonLd } from "../http.mjs";
import { polite } from "../polite.mjs";
import { MONTHS } from "./confsites.mjs";

const isEvent = (item) => /Event$/.test([item?.["@type"]].flat()[0] ?? "");

/** One schema.org event held in Spain (or online), as a source record. */
export function fromLd(item, extra = {}) {
  if (!isEvent(item) || !item.name || !item.startDate || /cancel|postpon/i.test(item.eventStatus)) return null;
  const place = [item.location].flat().find((l) => l && l["@type"] !== "VirtualLocation");
  const address = typeof place?.address === "object" ? place.address : null;
  const country = address?.addressCountry?.name ?? address?.addressCountry;
  if (country && !inSpain(country)) return null;
  const online = /Online/.test(item.eventAttendanceMode);
  // Some sites have only a day and write noon for both ends of it.
  const day = item.startDate === item.endDate;
  const offer = [item.offers].flat()[0];
  const organizer = [item.organizer].flat().find((o) => o?.["@type"] === "Organization")?.name ?? null;
  return {
    source_id: item.url ?? item["@id"], title: textOf(item.name), url: item.url,
    start: day ? item.startDate.slice(0, 10) : item.startDate, end: day ? null : item.endDate ?? null,
    city: online ? null : address?.addressLocality ?? cityIn(textOf(`${place?.name ?? ""} ${typeof place?.address === "string" ? place.address : ""}`)),
    region_hint: address?.addressRegion ?? null, venue: online ? null : place?.name ?? null,
    address: online ? null : address?.streetAddress ?? null, online, organizer, description: textOf(item.description) || null,
    free: offer ? Number(offer.price) === 0 : null,
    registration: /SoldOut/.test(offer?.availability) ? "full" : /InStock/.test(offer?.availability) ? "open" : null,
    fallback_type: "meetup", trusted: true, ...extra,
  };
}

// Odoo: ERP training days and business shows across the country. The listing
// is filtered by country (67 is Spain) and each event page has its data.
const ODOO = "https://www.odoo.com/event";
export function odooLinks(html) {
  const list = jsonLd(html).find((item) => item["@type"] === "CollectionPage")?.mainEntity;
  if (!Array.isArray(list?.itemListElement)) throw new Error("Missing Odoo event calendar");
  return list.itemListElement.map((item) => item.url).filter((url) => url?.startsWith(ODOO + "/"));
}
export function odooEvent(html) {
  const item = jsonLd(html).find(isEvent);
  if (!item) throw new Error("Missing Odoo event data");
  const event = fromLd(item);
  if (!event?.city) return null;
  const name = event.title.replace(/\s*-?\s*\[[^\]]*\]\s*$/, "");
  // The bracketed ones teach a module. Accounting or stock is not technology.
  if (/\[/.test(event.title) && !/\b(?:studio|python|xml|api|technical|t[eé]cnic[oa]s?|desarroll\w+|developers?|development|programaci[oó]n|framework|odoo\.sh)\b/i.test(name)) return null;
  return { ...event, source: "odoo", title: /odoo/i.test(name) ? name : `Odoo · ${name}`, organizer: "Odoo", keywords: "ERP software CRM",
    fallback_type: /\[/.test(event.title) ? "workshop" : "event" };
}
export async function odoo(http) {
  const web = polite(http), links = [];
  for (let page = 1; page <= 5; page++) {
    const found = odooLinks(await web.text(`${ODOO}${page > 1 ? `/page/${page}` : ""}?date=scheduled&country=67`));
    links.push(...found.filter((url) => !links.includes(url)));
    if (found.length < 12) break;
  }
  if (!links.length) return [];
  return collect("odoo", links, async (url, add) => add([odooEvent(await web.text(url))].filter(Boolean)), { allowGone: true });
}

// Global AI Community (Microsoft's AI user groups): one page lists every
// chapter's events. An online event only names its chapter, so the Spanish
// chapters come from the chapter list.
const GLOBAL_AI = "https://globalai.community";
export function globalaiChapters(html) {
  return [...html.matchAll(/data-title="([^"]*)"[^>]*data-date="[^"]*\/ Spain"/g)].map(([, name]) => textOf(name));
}
export function globalai(html, chapters = []) {
  const cards = [...html.matchAll(/<a class="card card-link" href="(\/e\/[^"]+)" data-fmt="(\w+)"[\s\S]*?<\/a>/g)];
  if (!cards.length) throw new Error("Missing Global AI Community calendar");
  return cards.flatMap(([card, path, format]) => {
    const [organizer, place = ""] = textOf(card.match(/<p class="cmeta">([\s\S]*?)<\/p>/)?.[1]).split(" · ").slice(-2);
    const start = card.match(/<time datetime="(20\d\d-\d\d-\d\dT\d\d:\d\d)"/)?.[1];
    const online = format === "online", spain = /^(.*),\s*Spain$/.exec(place || organizer);
    if (!start || !(spain || (online && chapters.includes(organizer)))) return [];
    return [{
      source: "globalai", source_id: path, title: textOf(card.match(/<h3>([\s\S]*?)<\/h3>/)?.[1]), url: GLOBAL_AI + path,
      start, end: null, city: online ? null : spain[1], online, organizer: place ? organizer : "Global AI Community",
      description: null, keywords: "IA Azure", free: true, registration: null, fallback_type: "meetup", trusted: true,
    }];
  });
}
export async function globalaiCrawl(http) {
  const web = polite(http);
  const list = await web.text(`${GLOBAL_AI}/events`);
  try {
    return globalai(list, globalaiChapters(await web.text(`${GLOBAL_AI}/chapters/`)));
  } catch (error) {
    return { records: globalai(list), warning: `globalai: chapters failed (${error.message})` };
  }
}

// Open Community Groups hosts the local groups of CNCF, LF Decentralized
// Trust, the R Consortium, RISC-V and other foundations.
const OCG = "https://ocgroups.dev";
const ZONES = { CET: "Europe/Madrid", CEST: "Europe/Madrid", WET: "Atlantic/Canary", WEST: "Atlantic/Canary" };
export const ocgGroups = (html) => [...new Set([...html.matchAll(/href="(\/[\w-]+\/group\/[\w-]+)"/g)].map(([, path]) => path))];
export function ocg(html, groups = []) {
  if (!/entity=events/.test(html)) throw new Error("Missing Open Community Groups calendar");
  return [...html.matchAll(/<a href="((\/[\w-]+\/group\/[\w-]+)\/event\/[\w-]+)"[\s\S]*?<\/a>/g)].flatMap(([card, path, group]) => {
    const spans = [...card.matchAll(/<span class="truncate">([\s\S]*?)<\/span>/g)].map(([, text]) => textOf(text));
    const when = spans.map((s) => /^(\w{3}) (\d{1,2}), (20\d\d)(?: · (\d{1,2}):(\d\d) ([AP])M (\w+))?/.exec(s)).find(Boolean);
    const place = spans.find((s) => /,\s*(?:ES|Spain)$/.test(s));
    const online = !place && groups.includes(group) && /Virtual/.test(textOf(card));
    if (!when || !(place || online)) return [];
    const [, name, dayOfMonth, year, hour, minute, half, zone] = when;
    const month = Object.entries(MONTHS).find(([word]) => word.startsWith(name.toLowerCase()) && /^[a-z]+$/.test(word))[1];
    const day = `${year}-${String(month).padStart(2, "0")}-${dayOfMonth.padStart(2, "0")}`;
    const parts = place?.split(",").map((s) => s.trim()) ?? [];
    return [{
      source: "ocgroups", source_id: path, title: textOf(card.match(/card-title[^>]*>([\s\S]*?)<\/div>/)?.[1]), url: OCG + path,
      start: ZONES[zone] ? `${day}T${String((Number(hour) % 12) + (half === "P" ? 12 : 0)).padStart(2, "0")}:${minute}` : day, end: null,
      timezone: ZONES[zone] ?? null, city: online ? null : cityIn(place), venue: online ? null : parts[0] || null, online,
      organizer: textOf(card.match(/<span class="phone:min-w-0 phone:truncate">([\s\S]*?)<\/span>/)?.[1]) || null,
      description: textOf(card.match(/line-clamp-2">([\s\S]*?)<\/p>/)?.[1]) || null, keywords: "open source cloud",
      free: null, registration: null, fallback_type: "meetup", trusted: true,
    }];
  });
}
export async function ocgCrawl(http) {
  const web = polite(http), out = [];
  const groups = ocgGroups(await web.text(`${OCG}/explore?entity=groups&ts_query=spain&limit=100`));
  for (let offset = 0; offset < 500; offset += 100) {
    const html = await web.text(`${OCG}/explore?entity=events&limit=100&offset=${offset}`);
    out.push(...ocg(html, groups));
    const total = Number(/of (\d+) results/.exec(textOf(html))?.[1] ?? 0);
    if (total <= offset + 100) return out;
  }
  return { records: out, warning: "ocgroups: page limit reached" };
}

// AI Tinkerers gives each city its own site with a list of its next events.
// Dinners there are by invitation.
const TINKERERS = ["barcelona", "madrid", "malaga", "valencia"];
export function tinkerers(html) {
  const list = jsonLd(html).find((item) => item["@type"] === "ItemList");
  if (!list && !/aitinkerers/i.test(html)) throw new Error("Missing AI Tinkerers calendar");
  return (list?.itemListElement ?? []).map(({ url, item }) => fromLd({ url, ...item }, { source: "aitinkerers", keywords: "IA agentes" }))
    .filter((event) => event?.url && !/\bVIP\b|private dinner|la sobremesa/i.test(event.title));
}
export const tinkerersCrawl = (http) => collect("aitinkerers", TINKERERS, async (city, add) =>
  add(tinkerers(await polite(http).text(`https://${city}.aitinkerers.org/`))), { separateHosts: true, allowGone: true });

// Two Barcelona venues with an open agenda.
export const runroomLinks = (html) => [...new Set([...html.matchAll(/href="(\/es\/eventos\/[\w-]+)"/g)].map(([, path]) => `https://www.runroom.com${path}`))];
export const runroom = (html) => [jsonLd(html).find(isEvent)].filter(Boolean).map((item) =>
  fromLd(item, { source: "runroom", organizer: "Runroom", keywords: "producto digital IA", city: "Barcelona",
    venue: "Runroom", address: "Carrer de Santa Eulàlia, 5" })).filter(Boolean);
export async function runroomCrawl(http) {
  const web = polite(http), links = runroomLinks(await web.text("https://www.runroom.com/eventos"));
  if (!links.length) throw new Error("Missing Runroom calendar");
  return collect("runroom", links.slice(0, 20), async (url, add) => add(runroom(await web.text(url))), { allowGone: true });
}
export function itnig(html, now) {
  const cards = [...html.matchAll(/<a\b[^>]*href="(\/events\/[^"]+)" data-event-card data-start="(\d+)" data-end="(\d*)"[\s\S]*?<\/a>/g)];
  if (!cards.length) throw new Error("Missing Itnig calendar");
  return cards.filter(([, , start, end]) => Number(end || start) * 1000 >= now.getTime()).map(([card, path, start, end]) => {
    const [venue, city] = textOf(card.match(/<\/h2><p>([\s\S]*?)<\/p>/)?.[1]).split(" · ");
    const price = card.match(/(\d+),(\d\d)\s*€/);
    return {
      source: "itnig", source_id: path, title: textOf(card.match(/<h2>([\s\S]*?)<\/h2>/)?.[1]), url: `https://itnig.net${path}`,
      start: new Date(start * 1000).toISOString(), end: end ? new Date(end * 1000).toISOString() : null, city: city ?? "Barcelona", venue, online: false,
      organizer: "Itnig", description: null, keywords: "startups", free: price ? false : /Gratis/.test(textOf(card)) ? true : null,
      price_min: price ? Number(`${price[1]}.${price[2]}`) : null, currency: price ? "EUR" : null, registration: null, fallback_type: "meetup", trusted: true,
    };
  });
}
export const itnigCrawl = async (http, now = new Date()) => itnig(await polite(http).text("https://itnig.net/events"), now);
