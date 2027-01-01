import { test } from "node:test";
import assert from "node:assert/strict";
import { completePrices, priceOf } from "../lib/ticketprices.mjs";
import { OFF } from "../api/_reading.js";

const page = (offers) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BusinessEvent", name: "IA", offers })}</script>`;
const offer = (lowPrice, highPrice = lowPrice) => [{ "@type": "AggregateOffer", lowPrice, highPrice, priceCurrency: "EUR", availability: "InStock" }];
const event = (n, over = {}) => ({ id: "e" + n, title: "IA", url: `https://www.eventbrite.es/e/ia-tickets-${n}`, date: "2027-02-10", free: null, price_min: null, currency: null, ...over });
const site = (pages, asked = []) => ({ asked, async text(url) {
  asked.push(url);
  const found = url.endsWith("/robots.txt") ? pages.robots ?? "User-agent: *\nDisallow: /login/*" : pages[url.match(/\d+$/)[0]];
  if (found === undefined || typeof found === "number") throw Object.assign(new Error("status"), { status: found ?? 404 });
  return found;
} });
const paid = (e) => [e.free, e.price_min, e.currency];

test("the price of a ticket page: free, from the cheapest one, or unsaid", () => {
  assert.deepEqual(priceOf(page(offer("0.0"))), { free: true, price_min: null, currency: null });
  assert.deepEqual(priceOf(page(offer("3.56", "33.5"))), { free: false, price_min: 3.56, currency: "EUR" });
  for (const html of ["", page([]), page(undefined), page(offer("")), page(offer("gratis"))]) assert.equal(priceOf(html), null, html);
});

test("the disabled ticket reader neither asks for prices nor reuses old ones", async () => {
  const http = site({ 1: page(offer("11")) }), events = [event(1), event(2, { free: true })];
  const previous = [event(1, { price_read: "2027-01-09", free: false, price_min: 7, currency: "EUR" })];
  assert.deepEqual(await completePrices(events, http, { previous, today: "2027-01-10" }), { asked: 0, priced: 0 });
  assert.deepEqual([http.asked, ...events.map(paid)], [[], [null, null, null], [true, null, null]]);
});

// Keep testing the dormant reader with local fixtures only.
function withTicketFixtures(t) {
  const index = OFF.indexOf("eventbrite");
  if (index < 0) return;
  OFF.splice(index, 1);
  t.after(() => OFF.splice(index, 0, "eventbrite"));
}

test("only Eventbrite's events without a price are asked, and once a week", async t => {
  withTicketFixtures(t);
  const events = [event(1), event(2), event(3, { free: true }), event(4, { url: "https://luma.com/4" }), event(5)];
  const http = site({ 1: page(offer("0.0")), 2: page(offer("22.41")), 5: page([]) });
  assert.deepEqual(await completePrices(events, http, { today: "2027-01-10" }), { asked: 3, priced: 2 });
  assert.equal(http.asked.length, 4, "robots.txt and three pages");
  assert.deepEqual([paid(events[0]), paid(events[1]), paid(events[4])], [[true, null, null], [false, 22.41, "EUR"], [null, null, null]]);
  const tomorrow = [event(1), event(2)], none = site({});
  await completePrices(tomorrow, none, { previous: events, today: "2027-01-11" });
  assert.deepEqual([none.asked, paid(tomorrow[0]), paid(tomorrow[1])], [[], [true, null, null], [false, 22.41, "EUR"]]);
  const later = [event(1)], changed = site({ 1: page(offer("10.0")) });
  await completePrices(later, changed, { previous: tomorrow, today: "2027-01-17" });
  assert.deepEqual([paid(later[0]), later[0].price_read], [[false, 10, "EUR"], "2027-01-17"]);
});

test("a refusal ends the turn and keeps last week's price, and robots.txt is obeyed", async t => {
  withTicketFixtures(t);
  const before = [event(1, { free: true, price_read: "2027-01-01" })];
  const events = [event(1), event(2)], refused = site({ robots: 405 });
  await completePrices(events, refused, { previous: before, today: "2027-01-10" });
  assert.deepEqual([refused.asked.length, paid(events[0]), paid(events[1])], [1, [true, null, null], [null, null, null]]);
  const blocked = site({ 1: 403, 2: page(offer("0.0")) });
  await completePrices([event(1), event(2)], blocked, { today: "2027-01-10" });
  assert.equal(blocked.asked.length, 2);
  const closed = site({ robots: "User-agent: *\nDisallow: /e/" });
  await completePrices([event(1)], closed, { today: "2027-01-10" });
  assert.equal(closed.asked.length, 1);
  const still = [event(1)];
  await completePrices(still, { text: () => assert.fail("nothing is asked for") }, { previous: before, today: "2027-01-10", aDay: 0 });
  assert.deepEqual(paid(still[0]), [true, null, null]);
});
