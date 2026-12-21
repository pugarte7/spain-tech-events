// Read each jam's own schedule and municipality. The worldwide week on
// the masthead is not the date of the local hackathon.
import { dayOf } from "../classify.mjs";
import { inSpain } from "../coverage.mjs";
import { pages, enrich } from "../pages.mjs";
import { textOf } from "../html.mjs";

const ROOT = "https://globalgamejam.org";

export function sites(html, year) {
  if (!/<option [^>]*value="ES"[^>]*selected[^>]*>Spain/i.test(html)) throw new Error("Missing Spain filter");
  const events = [];
  for (const [, path, title] of html.matchAll(/<a\b[^>]*href="(\/jam-sites\/\d{4}\/[\w-]+)"[^>]*rel="bookmark"[^>]*>(.*?)<\/a>/gs)) {
    if (!path.startsWith("/jam-sites/" + year + "/")) continue;
    events.push({ source:"globalgamejam", source_id:path, url:ROOT + path, title:textOf(title) });
  }
  return { events, more: /pager__item--next|rel="next"/.test(html) };
}

export function detail(html) {
  const part = name => html.split('field--name-field-' + name + ' ')[1]?.split('field--name-field-')[0] ?? "";
  const value = name => textOf(part(name).match(/class="field__item">([\s\S]*?)<\/div>/)?.[1]);
  const address = part("address");
  const field = name => textOf(address.match(new RegExp('class="' + name + '">([^<]+)'))?.[1]);
  const city = field("locality");
  if (!inSpain(field("country")) || !city) return null;
  // The directory labels wall times as UTC even when the ticket page uses
  // local time. Keep day precision and let the registration source add hours.
  const day = key => part("event-time-" + key).match(/<time datetime="(\d{4}-\d\d-\d\d)/)?.[1];
  const start = day("start"), end = day("end");
  if (!start || !end || end < start || /cancelled|canceled|cancelad[ao]/i.test(part("site-details"))) return null;
  const online = /^online only$/i.test(value("jam-site-type"));
  const fee = value("entrance-fee");
  return { start, end, city:online ? null : city, online, country:"ES", region_hint:field("administrative-area"),
    venue:online ? null : value("building-name"), address:online ? null : textOf(address.match(/<p class="address".*?>(.*?)<\/p>/s)?.[1]),
    organizer:"Global Game Jam", register_url:textOf(part("external-registration-link").match(/href="(https?:\/\/[^"]+)"/)?.[1]) || null,
    capacity:Number(value("maximum-capacity")) || null, free:/^(?:none|free|gratis|0 ?€?)$/i.test(fee) ? true : null,
    trusted:true, fallback_type:"hackathon", keywords:"Global Game Jam GGJ desarrollo de videojuegos game dev" };
}

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const year = Number(today.slice(0,4)) + (today.slice(5,7) > "02" ? 1 : 0);
  const index = await pages("globalgamejam", async page =>
    sites(await http.text(ROOT + "/jam-sites/" + year + "?country=ES" + (page > 1 ? "&page=" + (page - 1) : "")), year));
  const result = await enrich(index.records ?? index, async event => {
    Object.assign(event, detail(await http.text(event.url)));
  });
  const records = (result.records ?? result).filter(e => e.start);
  const warning = [index.warning, result.warning].filter(Boolean).join("; ");
  return warning ? {records, warning} : records;
}
