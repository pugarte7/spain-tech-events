import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS, canonicalCity, isTech, regionOf, topicsOf } from "../lib/classify.mjs";
import { searches } from "../lib/coverage.mjs";
import * as bevy from "../lib/sources/bevy.mjs";
import * as communities from "../lib/sources/communities.mjs";
import * as eventbrite from "../lib/sources/eventbrite.mjs";
import * as luma from "../lib/sources/luma.mjs";
import * as calendars from "../lib/sources/lumacalendars.mjs";
import * as meetup from "../lib/sources/meetup.mjs";

const error = (status) => Object.assign(new Error(String(status)), { status });
const time = "2027-01-08T15:00:00Z";
const meetupNode = (id, fields) => ({
  id, title: "Python meetup", dateTime: time, eventUrl: `https://www.meetup.com/example/events/${id}/`,
  group: { country: "es", city: "Vigo", timezone: "Europe/Madrid" }, ...fields,
});
const answer = (nodes, pageInfo) => ({ data: { eventSearch: { edges: nodes.map((node) => ({ node })), pageInfo } } });
const lumaEntry = (id, fields) => ({ event: {
  api_id: id, url: id, name: "Data meetup", start_at: time, location_type: "offline",
  geo_address_info: { country_code: "ES", city: "Oviedo" }, ...fields,
} });

test("the same city is searchable across provider spellings without guessing unknown towns", () => {
  const places = ["Bilbo", "Donostia / San Sebastián", "València", "Malaga", "Seville", "Mahón", "Hospitalet", "Barakaldo", "  Anceu ", null];
  assert.deepEqual(places.map(canonicalCity),
    ["Bilbao", "San Sebastián", "Valencia", "Málaga", "Sevilla", "Maó", "L'Hospitalet de Llobregat", "Barakaldo", "Anceu", null]);
  assert.equal(regionOf(canonicalCity("Bilbo")), "PV");
  assert.equal(regionOf("La Orotava"), "CN");
});

test("regional cybersecurity vocabulary and specialist events survive the tech filter", () => {
  for (const label of ["Ciberseguretat sense filtres", "Ciberseguridade", "Zibersegurtasuna", "¿Y si mañana te hackean?"])
    assert.deepEqual(topicsOf(label), ["security"]);
  assert.deepEqual(topicsOf("Shopify Partner Meetup Tenerife"), ["web"]);
  assert.deepEqual(topicsOf("A privacy gateway for EVM permissioned networks"), ["blockchain"]);
  for (const label of ["ISTQB® Foundation Training Course", "Codemotion Madrid 2027", "Re:Location IT Summit"])
    assert.ok(isTech(label), label);
  assert.equal(isTech("Conferencia de la diosa"), false);
});

test("both searches cover all regions, including the islands and autonomous cities, within daily limits", async () => {
  const planned = searches("ai", 6);
  assert.deepEqual(new Set(planned.map((s) => regionOf(s.city))), new Set(Object.keys(REGIONS)));
  const centres = new Set(planned.map((s) => [s.lat, s.lon].join(",")));
  assert.equal(centres.size, 55);
  const fromMeetup = [], fromLuma = [];
  const found = await meetup.crawl({ json: async (url, headers, { variables: { filter } }) => {
    fromMeetup.push([filter.lat, filter.lon].join(","));
    return answer([meetupNode("one")]);
  } });
  assert.equal(found.length, 1, "overlapping searches give one event");
  const listings = await luma.crawl({ json: async (url) => {
    const params = new URL(url).searchParams;
    if (params.has("latitude")) fromLuma.push([params.get("latitude"), params.get("longitude")].join(","));
    return { entries: [lumaEntry("one")] };
  } });
  assert.equal(listings.length, 1);
  for (const calls of [fromLuma, fromMeetup]) {
    assert.deepEqual(new Set(calls), centres);
    assert.equal(calls.length, 65);
  }
});

test("Meetup uses venue before group and does not invent a city from the search centre", () => {
  const foreign = { country: "pt", city: "Porto", timezone: "Europe/Lisbon" };
  const events = meetup.found(answer([
    meetupNode(1), meetupNode(2, { venue: foreign }), meetupNode(3, { group: foreign, venue: { country: "ES", city: "Tui" } }),
    meetupNode(4, { group: { country: "PT", timezone: "Europe/Madrid" }, eventType: "ONLINE" }),
    meetupNode(5, { group: { timezone: "Atlantic/Canary" }, eventType: "ONLINE" }),
    meetupNode(6, { group: {} }), meetupNode(7, { group: { country: "es" }, feeSettings: { amount: 0 } }),
    meetupNode(8, { status: "CANCELED" }),
  ]), "Madrid");
  assert.deepEqual(events.map((e) => [e.source_id, e.city, e.online, e.free]),
    [[1, "Vigo", false, true], [3, "Tui", false, true], [5, null, true, true], [7, null, false, true]]);
});

test("a denial stops that endpoint and preserves the earlier page as a partial read", async () => {
  const cursors = [];
  const result = await meetup.crawl({ json: async (url, headers, { variables }) => {
    cursors.push(variables.after);
    if (variables.after) throw error(403);
    return answer([meetupNode("first")], { hasNextPage: true, endCursor: "next" });
  } });
  assert.deepEqual(cursors, [null, "next"]);
  assert.deepEqual(result.records.map((e) => e.source_id), ["first"]);
  assert.match(result.warning, /403/);
  let calls = 0;
  await assert.rejects(eventbrite.crawl({ text: async () => { calls++; throw error(405); } }), /405/);
  assert.equal(calls, 1);
});

test("only public active groups are seeds, official links in the last index are followed within budget", async () => {
  const directory = [
    { status: "active", communityUrl: "https://meetup.com/es-ES/Tech-Vigo/", urls: { a: { url: "https://lu.ma/team" } },
      contactInfo: "https://meetup.com/contact", archivedUrls: ["https://luma.com/old"] },
    { status: "inactive", communityUrl: "https://meetup.com/inactive/", urls: ["https://luma.com/gone"] },
    { status: "active", urls: ["https://notmeetup.com/abc", "https://meetup.com/members/1", "https://luma.com/user/123"] },
  ];
  assert.deepEqual(communities.groups(directory), ["tech-vigo"]);
  assert.deepEqual(calendars.slugs(directory), ["team"]);
  const visited = new Set();
  const previous = { events: [{ register_url: "https://www.meetup.com/es/new-tech/events/1/", also: ["https://notmeetup.com/private/"] },
    ...Array.from({ length: 60 }, (_, i) => ({ url: `https://meetup.com/group${i}/events/1/` }))] };
  const state = { "Event:1": meetupNode(1), "Event:2": meetupNode(2, { venue: { country: "PT" } }) };
  const page = `<script type="application/json" id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } })}</script>`;
  const http = { json: async () => directory, text: async (url) => {
    const group = new URL(url).pathname.split("/")[1];
    visited.add(group);
    if (group !== "new-tech") throw error(404);
    return page;
  } };
  const result = await communities.crawl(http, new Date("1970-01-01"), previous);
  assert.equal(visited.has("tech-vigo"), true);
  assert.equal(visited.has("private"), false);
  assert.equal([...visited].filter((g) => /^group\d+$/.test(g)).length, 39);
  assert.deepEqual(result.map((e) => e.source_id), [1]);
  await communities.crawl(http, new Date("1970-01-02"), previous);
  assert.equal([...visited].filter((g) => /^group\d+$/.test(g)).length, 60, "rotation reaches the remaining groups");
});

test("Luma calendars follow community accounts and cursor pages even if the directory is down", async () => {
  const queries = [];
  const previous = {
    events: [{ socials: { luma: "https://luma.com/team" }, url: "https://luma.com/event-id" }],
    communities: [{ url: "https://group.test", socials: { luma: "https://luma.com/cached-group" } }],
  };
  const http = { json: async (url) => {
    const { host, searchParams } = new URL(url);
    if (host !== "api.lu.ma") throw error(503);
    if (searchParams.has("url")) {
      const slug = searchParams.get("url");
      queries.push(slug);
      if (slug !== "team") throw error(404);
      return { kind: "calendar", data: { calendar: { api_id: "cal-1", name: "Team", slug } } };
    }
    if (searchParams.get("pagination_cursor") === "next&2") return { entries: [lumaEntry("two")] };
    return { entries: [lumaEntry("one")], has_more: true, next_cursor: "next&2" };
  } };
  const result = await calendars.crawl(http, undefined, previous);
  assert.match(result.warning, /directory/);
  assert.deepEqual(result.records.map((e) => [e.source_id, e.socials.luma]), [["one", "https://luma.com/team"], ["two", "https://luma.com/team"]]);
  assert.equal(queries.includes("event-id"), false);
  assert.equal(queries.includes("cached-group"), true);
});

test("an explicit foreign country overrides a Spanish clock and private data stays out of Luma", () => {
  const online = { location_type: "online", timezone: "Africa/Ceuta", geo_address_info: {} };
  const events = luma.parse({ entries: [
    lumaEntry("ceuta", online), lumaEntry("foreign", { ...online, geo_address_info: { country_code: "FR" } }),
    lumaEntry("cancelled", { canceled_at: time }), lumaEntry("private", { visibility: "private" }),
    lumaEntry("hidden", { geo_address_info: { country: "España", mode: "obfuscated", full_address: "hidden" }, coordinate: { latitude: 42, longitude: 1 } }),
  ] });
  assert.deepEqual(events.map((e) => [e.source_id, e.online, e.address, e.lat]), [["ceuta", true, null, null], ["hidden", false, null, null]]);
  for (const calendar of [undefined, { name: "Personal" }, { name: "A person", is_personal: true }, { name: "Person", personal_user_api_id: "u" }]) {
    const event = luma.record({ ...lumaEntry("public"), calendar, hosts: [{ name: "A person" }] });
    assert.deepEqual([event.organizer, event.socials], [null, null]);
  }
});

test("Luma stops at a rate limit and keeps the records already listed", async () => {
  const calls = [];
  const result = await luma.crawl({ json: async (url) => {
    calls.push(url);
    if (calls.length > 1) throw error(429);
    return { entries: [lumaEntry("vague", { name: "Spring Gathering" })], has_more: true, next_cursor: "second" };
  } });
  assert.equal(calls.length, 2, "do not request detail pages after a rate limit");
  assert.equal(result.records[0].source_id, "vague");
  assert.match(result.warning, /429/);
});

const listing = (items) => `<script type="application/ld+json">${JSON.stringify({
  "@type": "ItemList", itemListElement: items.map((item) => ({ item })),
})}</script>`;
test("Eventbrite counts unfiltered results for pagination and checks the country of online listings", async () => {
  const item = { url: "https://www.eventbrite.es/e/js-100", name: "JavaScript", startDate: time,
    location: { address: { addressCountry: { name: "ES" }, addressLocality: "Salamanca" } }, offers: { price: null } };
  const foreign = { ...item, location: { "@type": "VirtualLocation", address: { addressCountry: "MX" } } };
  const virtual = { ...item, url: "https://www.eventbrite.es/e/js-200", location: { "@type": "VirtualLocation" } };
  const events = eventbrite.parse(listing([item, foreign, virtual, { ...virtual, organizer: { address: { addressCountry: "ES" } } },
    { ...item, eventStatus: "https://schema.org/EventCancelled" }]));
  assert.deepEqual(events.map((e) => [e.source_id, e.online, e.free]), [["100", false, null], ["200", true, null]]);
  const found = await eventbrite.crawl({ text: async (url) => {
    if (url.endsWith("/spain/tech/?page=1")) return listing(Array(15).fill(foreign));
    return listing(url.endsWith("/spain/tech/?page=2") ? [item] : []);
  } });
  assert.equal(found[0].city, "Salamanca");
});

test("Eventbrite joins local times by ID and follows pagination even for a short page", async () => {
  const date = "2027-07-12";
  const item = (id) => ({ url: `https://www.eventbrite.es/e/topic-${id}`, name: "AI", startDate: date, endDate: date,
    location: { address: { addressCountry: "ES", addressLocality: "Madrid" } } });
  const detail = (id, fields) => ({ eventbrite_event_id: id, url: `https://www.eventbrite.com/e/event-${id}`,
    start_date: date, start_time: "15:30", end_date: date, end_time: "17:00", timezone: "Europe/Madrid", ...fields });
  const payload = { search_data: { events: {
    pagination: { page_number: 1, page_count: 8 },
    results: [
      detail(4, { is_cancelled: true }), detail(3, { is_protected_event: true }), detail(2, { hide_end_date: true }), detail(1),
      detail(5, { name: "Python", timezone: "Atlantic/Canary", primary_venue: { address: { country: "ES", city: "La Laguna" } } }),
    ],
  } } };
  const html = listing([1, 2, 3, 4].map(item)) + `<script>window.__SERVER_DATA__ = ${JSON.stringify(payload)};</script>`;
  const pages = [];
  const events = await eventbrite.crawl({ text: async (url) => {
    if (!url.includes("/spain/tech/")) return listing([]);
    pages.push(new URL(url).searchParams.get("page"));
    return html;
  } });
  assert.deepEqual(pages, ["1", "2"]);
  assert.deepEqual(events.map((e) => [e.source_id, e.start, e.end]), [
    ["1", date + "T15:30:00+02:00", date + "T17:00:00+02:00"],
    ["2", date + "T15:30:00+02:00", null],
    ["5", date + "T15:30:00+01:00", date + "T17:00:00+01:00"],
  ]);
  assert.equal(eventbrite.parse(listing([item(1)]) + "<script>window.__SERVER_DATA__ = {bad};</script>")[0].start, date);
  const abroad = (timezone) => eventbrite.parse(listing([item(6)]) + `<script>window.__SERVER_DATA__ = ${JSON.stringify({ search_data: { events: {
    pagination: { page_number: 1, page_count: 1 }, results: [detail(6, { timezone })] } } })};</script>`)[0];
  assert.deepEqual([abroad("Europe/London").start, abroad("UTC").end], [date, date], "an event in Madrid on London's clock keeps only its day");
  assert.equal(abroad("Europe/Paris").start, date + "T15:30:00+02:00");
});

test("Eventbrite keeps a confirmed multi-day range without inventing closing times", () => {
  const item = { url: "https://eventbrite.es/e/topic-123", name: "Madrid Conference",
    startDate: "2027-05-12T10:00:00+02:00", endDate: "2027-05-12T12:00:00+02:00",
    location: { address: { addressCountry: "ES" } } };
  const [conference] = eventbrite.parse(listing([{ ...item, description: "Nos vemos el 12 y 13 de mayo de 2027." }]));
  assert.deepEqual([conference.start, conference.end], ["2027-05-12", "2027-05-13"]);
  const [course] = eventbrite.parse(listing([{ ...item, name: "Software testing (3 days)" }]));
  assert.deepEqual([course.start, course.end], [item.startDate, null]);
  const [unrelated] = eventbrite.parse(listing([{ ...item, description: "Also see the 14–15 May 2027 workshop." }]));
  assert.equal(unrelated.end, item.endDate);
  for (const description of ["Fecha por confirmar", "Dates to be announced", "Детали по дате и месту опубликуем позже."])
    assert.deepEqual(eventbrite.parse(listing([{ ...item, description }])), []);
});

test("Bevy tolerates a vendor outage without following next links off-site", async () => {
  const hosts = new Set();
  const result = await bevy.crawl({ json: async (url) => {
    const host = new URL(url).hostname;
    hosts.add(host);
    if (host !== "gdg.community.dev") throw error(403);
    return { links: { next: "https://elsewhere.test/next" }, results: [
      { id: 8, title: "Java", url: "https://gdg.community.dev/x", start_date: time, chapter: { city: "UCAM Catholic University of Murcia", country: "ES" } },
    ] };
  } });
  assert.equal(hosts.has("elsewhere.test"), false);
  assert.ok(hosts.size > 1);
  assert.equal(result.records[0].city, "Murcia");
  assert.match(result.warning, /invalid next page/);
});

test("a changed feed or access-denied HTML is not a successful empty crawl", async () => {
  assert.throws(() => meetup.found({ data: {} }), /missing search/);
  assert.throws(() => meetup.parse('<script id="__NEXT_DATA__">{}</script>'), /no group data/);
  assert.throws(() => luma.parse({}), /missing entries/);
  assert.throws(() => bevy.parse({}), /missing results/);
  assert.throws(() => eventbrite.parse("<html>challenge</html>"), /missing results/);
  assert.deepEqual(eventbrite.parse(listing([])), []);
  await assert.rejects(calendars.crawl({ json: async () => ({}) }), /missing calendar/);
});
