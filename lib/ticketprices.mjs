// Eventbrite's listings no longer say what an event costs, and its own page does,
// in the data it publishes for search engines. Each page is read once a week, in
// the daily crawl's own turn for that site, and robots.txt decides whether it is.
import { jsonLd } from "./http.mjs";
import { robotsFor } from "./eventpages.mjs";
import { OFF } from "../api/_reading.js";

const TICKETS = /(?:^|\.)eventbrite\.[a-z.]+$/, A_DAY = 60, WEEK = 7 * 86400000;
const silent = (e) => e.free == null && e.price_min == null;

/** The cheapest ticket of an event's page, or null when the page does not say. */
export function priceOf(html) {
  const offers = jsonLd(html).filter((node) => /Event/.test(String(node["@type"]))).flatMap((node) => node.offers ?? []);
  const prices = offers.map((o) => [String(o?.lowPrice ?? o?.price ?? "").trim(), o?.priceCurrency])
    .filter(([price]) => /^\d+(?:\.\d+)?$/.test(price)).map(([price, currency]) => [Number(price), currency]).sort(([a], [b]) => a - b);
  if (!prices.length) return null;
  const [low, currency] = prices[0];
  return low === 0 ? { free: true, price_min: null, currency: null } : { free: false, price_min: low, currency: currency ?? "EUR" };
}

/** Puts its price in each event whose listing gives none: last week's, or the page's. With `aDay` 0 nothing is asked. */
export async function completePrices(events, http, { previous = [], today, aDay = A_DAY } = {}) {
  // Even with aDay=0 the weekly reader would restore last week's prices.
  if (OFF.includes("eventbrite")) return { asked: 0, priced: 0 };
  const prior = new Map(previous.flatMap((e) => [e.id, ...(e.also_ids ?? [])].map((id) => [id, e]))), sites = new Map();
  let left = aDay;
  for (const event of events) {
    const { host } = new URL(event.url), before = prior.get(event.id);
    if (!TICKETS.test(host) || !silent(event)) continue;
    if (before?.price_read && before.url === event.url)
      for (const field of ["free", "price_min", "currency", "price_read"]) event[field] = before[field];
    if (Date.parse(today) - Date.parse(event.price_read) < WEEK || left-- <= 0) continue;
    (sites.get(host) ?? sites.set(host, []).get(host)).push(event);
  }
  const report = { asked: 0, priced: 0 };
  await Promise.all([...sites].map(async ([host, list]) => {
    let robots;
    try { robots = robotsFor(await http.text(`https://${host}/robots.txt`)); }
    catch { return; }
    for (const event of list) {
      if (!robots.allows(new URL(event.url).pathname)) continue;
      try {
        report.asked++;
        const price = priceOf(await http.text(event.url));
        if (!price) continue;
        Object.assign(event, price, { price_read: today });
        report.priced++;
      } catch (error) {
        // A refusal ends the turn of this site. A page that fails is asked again tomorrow.
        if ([401, 403, 405, 429].includes(error.status)) break;
      }
    }
  }));
  return report;
}
