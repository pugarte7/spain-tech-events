import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../scripts/events.mjs";
import { SOURCES } from "../lib/sources/index.mjs";
import { dates } from "../lib/sources/devpost.mjs";
import { parse as startupEvents } from "../lib/sources/startupjobs.mjs";

const tedx = {
  id: "1", title: "TEDxAlcoi Youth", groupName: "TEDxAlcoi", availability: "SPACES_AVAILABLE",
  beginAt: "2027-01-13T23:00:00Z", endAt: "2027-01-13T23:00:00Z", venue: { countryName: "Spain", city: "Alcoi" },
};
const tedHtml = (pageProps) => '<script id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps } }) + "</script>";
const directory = (events, page = 1, hasNextPage = false) => tedHtml({
  query: { autocompleteFilter: "Spain" }, directory: { status: "ok", events, pageInfo: { page, hasNextPage } },
});
const site = "https://www.ted.com/tedx/events";

test("TEDx reads every Spain page, keeps local days and public ticket links, and omits personal contact details", async () => {
  const second = { ...tedx, id: "2", title: "TEDxCasco Antiguo", venue: { city: "Sevilla", countryName: "Spain", name: "Teatro" },
    beginAt: "2027-04-23T14:00:00Z", endAt: "2027-04-23T18:00:00Z" };
  const tickets = "https://example.org/tickets";
  const html = {
    [site + "?q=Spain"]: directory([tedx, { ...tedx, id: "3", venue: { countryName: "Peru" } }, { ...tedx, id: "4", isPast: true }], 1, true),
    [site + "?q=Spain&page=2"]: directory([second], 2),
    [site + "/1"]: tedHtml({ detail: { event: { ...tedx, rsvpUrl: "https://linkedin.com/in/person",
      organizers: [{ name: "Private" }], rsvpEmail: "private@example.org" } } }),
    [site + "/2"]: tedHtml({ detail: { event: { ...second, rsvpUrl: "https://example.org/",
      links: [{ name: "Tickets", url: tickets }, { name: "Website", url: "https://example.org/" }] } } }),
  };
  const events = await SOURCES.tedx.crawl({ text: async (url) => html[url] });
  assert.equal(events.length, 2);
  assert.doesNotMatch(JSON.stringify(events), /person|private/i);
  const [a, b] = events.map((e) => normalize(e));
  assert.deepEqual([a.type, a.start, a.end, a.register_url, a.registration], ["tedx", "2027-01-14", null, a.url, null]);
  assert.deepEqual([b.start, b.venue, b.register_url, b.registration, b.socials.website],
    ["2027-04-23T16:00:00+02:00", "Teatro", tickets, "open", "https://example.org/"]);
});

test("TEDx preserves the whole directory when detail pages are blocked and rejects unfiltered or broken HTML", async () => {
  let requests = 0;
  const { records, warning } = await SOURCES.tedx.crawl({ text: async () => {
    if (++requests > 1) throw Object.assign(new Error("blocked"), { status: 403 });
    return directory([{ ...tedx, availability: "INVITE_ONLY" }, { ...tedx, id: "2", ticketsComingSoon: true },
      { ...tedx, id: "3", availability: "SOLD_OUT", beginAt: "2027-01-13T15:00:00Z", endAt: "2027-01-13T15:00:00Z" }]);
  } });
  assert.equal(requests, 2);
  assert.match(warning, /detail/);
  assert.deepEqual(records.map((e) => e.registration), ["invite_only", "not_open_yet", "full"]);
  assert.equal(records[2].start, "2027-01-13T15:00:00Z");
  const placeholder = { ...tedx, id: "5", beginAt: "2027-05-14T22:00:00Z", endAt: "2027-05-15T10:00:00Z" };
  const [unset] = await SOURCES.tedx.crawl({ text: async (url) => url.endsWith("/5") ? tedHtml({ detail: { event: placeholder } }) : directory([placeholder]) });
  assert.deepEqual([unset.start, unset.end], ["2027-05-15", null], "midnight is an hour nobody has set");
  await assert.rejects(SOURCES.tedx.crawl({ text: async () => directory([tedx]).replace('"Spain"', 'null') }), /Spain/);
  await assert.rejects(SOURCES.tedx.crawl({ text: async () => "<html/>" }), /page data/);
});

test("MLH can find a Spanish hackathon on page three and ignores past events and foreign venues", async () => {
  const event = { id: "xyz", name: "HackUDC", websiteUrl: "https://hackudc.com/", venueAddress: { country: "ES", city: "A Coruña" },
    startsAt: "2027-02-26T22:00:00Z", endsAt: "2027-02-28T23:59:59Z", dateRange: "FEB 26 - 28" };
  const records = await SOURCES.mlh.crawl({ text: async (url) => {
    const page = Number(new URL(url).searchParams.get("upcoming_page") ?? 1);
    const other = { ...event, location: "Madrid, Spain", venueAddress: { country: "US" } };
    const data = { props: { upcomingEvents: [page === 3 ? event : other], pastEvents: [event] },
      scrollProps: { upcomingEvents: { currentPage: page, nextPage: page < 3 ? page + 1 : null } } };
    return '<script type="application/json" data-page="app">' + JSON.stringify(data) + "</script>";
  } });
  assert.equal(records.length, 1);
  assert.deepEqual([records[0].city, records[0].start, records[0].end], ["A Coruña", "2027-02-26", "2027-02-28"]);
});

test("Devpost checks the country and keeps the first page when the next fails", async () => {
  assert.deepEqual(dates("Dec 29 – Jan 03, 2027"), ["2026-12-29", "2027-01-03"]);
  const { records, warning } = await SOURCES.devpost.crawl({ json: async (url) => {
    if (new URL(url).searchParams.get("page") === "2") throw new Error("offline");
    const hackathons = ["Valencia, Venezuela", "Online", "Campus, Valencia, Spain"].map((location, id) => ({
      id, title: "Hackathon", displayed_location: { location }, submission_period_dates: "Mar 01 - 03, 2027", invite_only: true,
    }));
    return { hackathons, meta: { total_count: 5, per_page: 3 } };
  } });
  assert.match(warning, /page 2/);
  assert.deepEqual(records.map((e) => [e.city, e.registration]), [["Valencia", "invite_only"]]);
});

test("Hackathon Hub follows only first-party Markdown pages and checks the canonical event before using a link", async () => {
  const hub = "https://hackathonhub.eu/events/";
  const list = [hub + "one", hub + "two", "https://example.org/events/fake"].map((url) =>
    "\n## Hack Madrid\n\n- **Date:** 2027-05-12\n- **Location:** Madrid, ES\n- **URL:** " + url + "\n").join("");
  const { records, warning } = await SOURCES.hackathonhub.crawl({ text: async (url) => url.endsWith(".txt") ? list :
    '---\nurl: "https://luma.com/abc"\ncanonical: "https://hackathonhub.eu/events/one"\n---\n' });
  assert.match(warning, /detail/);
  assert.deepEqual(records.map((e) => normalize(e).register_url), ["https://luma.com/abc", hub + "two"]);
});

test("ONKLUB keeps scheduled Spanish hackathons, using the public event page even if the secondary offer URL is broken", async () => {
  const base = "https://onklub.com/eventos";
  const ld = (obj) => '<script type="application/ld+json">' + JSON.stringify(obj) + "</script>";
  const name = "HACKATHON MOVILIDAD MADRID 2027";
  const itemListElement = ["madrid", "other", "cancelled"].map((slug) => ({ name, url: base + "/" + slug }));
  const records = await SOURCES.onklub.crawl({ text: async (url) => {
    if (url === base) return ld({ "@type": "ItemList", itemListElement });
    return ld({ "@type": "Event", name, url, startDate: "2027-03-12", endDate: "2027-03-14",
      offers: { price: 0, url: "https://onklub.com/evento/broken" },
      location: url.endsWith("other") ? { address: { addressCountry: "US" } } : { name: "Universidad" },
      eventStatus: url.endsWith("cancelled") ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled" });
  } });
  assert.equal(records.length, 1);
  const e = normalize(records[0]);
  assert.deepEqual([e.city, e.free, e.type, e.register_url], ["Madrid", true, "hackathon", base + "/madrid"]);
});

test("StartupJobs limits itself to Spanish tech events, using local dates, direct links and the lowest price", () => {
  const event = { city: "Madrid", starts_on: "2027-01-09", start_time: "19:00", timezone: "Europe/Madrid", price: "De 6,05 a 32,67 EUR" };
  const entry = { title: "AI Meetup", url: "https://www.startupjobs.es/eventos/1-ai", external_url: "https://luma.com/abc",
    _event: event, date_published: "2026-09-11" };
  const events = startupEvents({ items: [entry, { ...entry, title: "Feria de turismo" }, { ...entry, url: "https://www.startupjobs.es/jobs/1" },
    { ...entry, _event: { ...event, country: "MX" } }, { ...entry, _event: { ...event, city: "París" } },
    { ...entry, _event: { ...event, timezone: "Europe/Paris" } },
    { ...entry, _event: { ...event, price: "Gratis (General), XPRO 99 EUR" } }] }).map((e) => normalize(e)).filter(Boolean);
  assert.equal(events.length, 2);
  assert.deepEqual([events[0].start, events[0].price_min, events[0].register_url], ["2027-01-09T19:00:00+01:00", 6.05, entry.external_url]);
  assert.deepEqual([events[1].free, events[1].price_min], [true, null]);
});
