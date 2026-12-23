// StartupJobs exposes a JSON Feed for its Spanish event calendar. Publication
// time is unrelated to the event's local date. Some listings are general
// trade fairs, so they still go through the ordinary tech filter.
import { priceIn, regionOf } from "../classify.mjs";
import { inSpain, spanishClock } from "../coverage.mjs";
import { publicUrl } from "../socials.mjs";

const TYPES = ["meetup", "networking", "conference", "workshop"];
const local = (date, time) => date && time ? date + "T" + time : date;

function priceOf(value) {
  const price = String(value ?? "").trim();
  // Don't read a premium ticket in a free event or a previous edition's
  // price as the minimum. Ranges give the currency after the upper bound.
  if (/^(gratis|gratuit[oa]|free)\b(?!\s+para\b)/i.test(price)) return { free: true };
  if (/^(entradas? )?de pago\b/i.test(price)) return { free: false };
  if (!/^(?:desde\s+|de\s+)?[\d€]/i.test(price)) return {};
  const range = price.match(/^de\s+([\d,.]+)\s+a\s+[\d,.]+\s*(EUR|€)/i);
  const [price_min, currency] = priceIn(range ? range[1] + " " + range[2] : price) ?? [];
  return { price_min, currency };
}

export function parse(feed) {
  if (!Array.isArray(feed?.items)) throw new Error("startupjobs: no event feed");
  return feed.items.flatMap((item) => {
    const { id, url, title, external_url, content_text, _event: e } = item ?? {};
    if (!e?.starts_on || !title || !/^https:\/\/www\.startupjobs\.es\/eventos\//.test(url)) return [];
    const online = e.format === "online";
    const country = e.country_code ?? e.country;
    if ((country && !inSpain(country)) || (e.timezone && !spanishClock(e.timezone))) return [];
    if (!country && !regionOf(e.city) && !/\b(?:Spain|España)\b/i.test(e.address) && !(online && spanishClock(e.timezone))) return [];
    return [{
      source: "startupjobs", source_id: id ?? url, title, url, register_url: publicUrl(external_url),
      start: local(e.starts_on, e.start_time), end: local(e.ends_on, e.end_time), timezone: e.timezone,
      online, city: online ? null : e.city, venue: online ? null : e.venue, address: online ? null : e.address,
      organizer: e.organizer, // A listing without a text gives its venue in place of one.
      description: e.venue && content_text?.startsWith(`${e.venue}\n`) ? null : content_text, fallback_type: TYPES.includes(e.type) ? e.type : e.type === "pitch" ? "talk" : "event",
      ...priceOf(e.price), trusted: false,
    }];
  });
}

export const crawl = async (http) => parse(await http.json("https://www.startupjobs.es/feed/events.json"));
