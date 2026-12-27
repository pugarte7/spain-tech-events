import assert from "node:assert/strict";
import { test } from "node:test";
import * as exponential from "../lib/sources/exponential.mjs";
import * as luma from "../lib/sources/luma.mjs";
import { build, normalize } from "../scripts/events.mjs";
import reviewed from "../data/reviewed.json" with { type: "json" };

const NOW = new Date("2026-12-23T12:00:00Z");
const error = (status) => Object.assign(new Error(String(status)), { status });
const fold = (line) => line.replace(/(.{70})(?=.)/gu, "$1\r\n ");
const text = (value) => value.replace(/[\\,;]/g, "\\$&").replace(/\n/g, "\\n");
/** One entry as Luma writes it. No address at all is an online event. */
const entry = (id, { title = "Python meetup", at = "20270108T150000Z", until = "20270108T170000Z", address = "Pier 01\nBarcelona, Spain",
  location = "Pier 01, Plaça de Pau Vila, 1, 08039 Barcelona, Spain", geo = "41.3815;2.1858", about = "", url = `https://luma.com/${id}` } = {}) => [
  "BEGIN:VEVENT", `DTSTART${at.length === 8 ? ";VALUE=DATE" : ""}:${at}`, `DTEND${until.length === 8 ? ";VALUE=DATE" : ""}:${until}`,
  'ORGANIZER;CN="Jane Roe":MAILTO:calendar-invite@lu.ma', `UID:evt-${id}@events.lu.ma`, `SUMMARY:${text(title)}`,
  `DESCRIPTION:${text(`Get up-to-date information at: ${url}\n\n${address ? `Address:\n${address}\n\n` : ""}${about ? `${about}\n\n` : ""}Hosted by Jane Roe & 2 others`)}`,
  `LOCATION:${text(address && !/^Check/.test(address) ? location : `https://luma.com/event/evt-${id}`)}`, ...(geo && address ? [`GEO:${geo}`] : []),
  "STATUS:TENTATIVE", "END:VEVENT"].map(fold).join("\r\n");
const feed = (...entries) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...entries, "END:VCALENDAR"].join("\r\n");
const HIDDEN = "Check event page for more details.";
const calendar = { id: "cal-1", slug: "pybcn", name: "Python Barcelona", links: ["https://pybcn.org"] };

test("a Luma subscription gives the event, its place and its calendar, and never a host's name", () => {
  const [event] = luma.parse(feed(entry("abc", { about: "Talks about typing, asyncio and packaging." })), calendar, NOW);
  assert.deepEqual([event.source_id, event.url, event.start, event.city, event.venue, event.lat, event.online, event.organizer],
    ["evt-abc", "https://luma.com/abc", "2027-01-08T15:00:00Z", "Barcelona", "Pier 01", 41.3815, false, "Python Barcelona"]);
  assert.equal(event.description, "Talks about typing, asyncio and packaging.");
  assert.deepEqual(normalize(event).socials, { website: "https://pybcn.org", luma: "https://luma.com/pybcn" });
  const [alone] = luma.parse(feed(entry("abc")), null, NOW);
  assert.deepEqual([alone.organizer, alone.socials, alone.description], [null, null, null], "a city page names no organiser");
  assert.doesNotMatch(JSON.stringify([event, alone]), /Jane|Hosted/);
});

test("only what takes place in Spain is kept, whatever the calendar", () => {
  const madrid = { address: "La Nave\nMadrid, Comunidad de Madrid\nSpain", geo: "40.3476;-3.696", location: "La Nave, C. Cifuentes, 5, 28021 Madrid, Spain" };
  const events = luma.parse(feed(entry("bcn"), entry("mad", madrid), entry("lis", { address: "Hub\nLisboa, Portugal", geo: "38.73;-9.15" }),
    entry("ny", { address: HIDDEN, geo: null }), entry("tba", { address: "TBA", geo: null }), entry("past", { at: "20261201T150000Z", until: "20261201T170000Z" })), calendar, NOW);
  assert.deepEqual(events.map((e) => [e.source_id, e.city, e.venue]), [["evt-bcn", "Barcelona", "Pier 01"], ["evt-mad", "Madrid", "La Nave"]]);
  const outside = feed(entry("x")).replace("evt-x@", "calev-x@");
  assert.deepEqual(luma.parse(outside, calendar, NOW), [], "a link to an event published elsewhere");
});

test("an online event counts when the calendar meets in Spain, its past meetings included", () => {
  const online = entry("zoom", { address: null }), past = { at: "20250108T150000Z", until: "20250108T170000Z" };
  const abroad = entry("ber", { ...past, address: "Hub\nBerlin, Germany", geo: "52.5;13.4" });
  assert.deepEqual(luma.parse(feed(online, entry("old", past)), calendar, NOW).map((e) => [e.source_id, e.online, e.city ?? null]), [["evt-zoom", true, null]]);
  assert.deepEqual(luma.parse(feed(online, abroad, entry("old", past)), calendar, NOW), [], "half abroad says nothing");
  assert.deepEqual(luma.parse(feed(online), null, NOW), []);
});

test("a hidden address gives the city only in the middle of a big one, never the town of its title", () => {
  const place = (title, geo) => { const [e] = luma.parse(feed(entry("h", { title, geo, address: HIDDEN })), calendar, NOW); return e && [e.city, e.region_hint, e.venue, e.lat]; };
  assert.deepEqual(place("Python night", "41.3917;2.1735"), ["Barcelona", "CT", undefined, undefined]);
  assert.deepEqual(place("Drone Workshop Barcelona", "41.7443;1.8038"), [null, "CT", undefined, undefined], "it is 50 km away");
  assert.equal(place("Python night", "38.7223;-9.1393"), undefined, "Lisbon");
  const [event] = luma.parse(feed(entry("h", { title: "Drone Workshop Barcelona", geo: "41.7443;1.8038", address: HIDDEN })), calendar, NOW);
  assert.deepEqual([normalize(event).city, normalize(event).region], [null, "CT"]);
});

test("an end months away is dropped and a feed of whole days keeps its days", () => {
  const ends = (at, until) => luma.parse(feed(entry("a", { at, until })), calendar, NOW).map((e) => [e.start, e.end])[0];
  assert.deepEqual(ends("20270224", "20271210"), ["2027-02-24", null]);
  assert.deepEqual(ends("20270208", "20270213"), ["2027-02-08", "2027-02-12"], "iCalendar ends the day after");
});

test("the list of calendars has no repeats and no person's account", () => {
  for (const key of ["id", "slug"]) { const all = luma.CALENDARS.map((c) => c[key]?.toLowerCase()).filter(Boolean); assert.equal(new Set(all).size, all.length); }
  assert.ok(luma.CALENDARS.every((c) => /^cal-\w{15}$/.test(c.id) && c.name && !/^personal$/i.test(c.name)));
  assert.ok(luma.CALENDARS.flatMap((c) => c.links ?? []).every((url) => /^https?:/.test(url) && !/linkedin\.com\/in\//.test(url)));
});

const page = (found) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { initialData: { data: { calendar: found } } } } })}</script>`;
const site = (answer) => { const asked = []; return { asked, json: async () => { throw error(503); }, text: async (url) => { asked.push(url); return answer(url); } }; };

test("new calendars come from the communities' links, and a person's own is not followed", async () => {
  const previous = { events: [{ socials: { luma: "https://luma.com/team" }, url: "https://luma.com/event-id" }],
    communities: [{ url: "https://group.test", socials: { luma: "https://luma.com/someone" } }] };
  const http = site((url) => url.endsWith("/team") ? page({ api_id: "cal-team", name: "Python team", slug: "team" })
    : url.endsWith("/someone") ? page({ api_id: "cal-someone", name: "Jane", is_personal: true })
    : url.endsWith("id=cal-team") ? feed(entry("one"), entry("two")) : feed());
  const result = await luma.crawl(http, NOW, previous);
  assert.match(result.warning, /directory/, "even if the directory is down");
  assert.deepEqual(result.records.map((e) => [e.source_id, e.organizer]), [["evt-one", "Python team"], ["evt-two", "Python team"]]);
  assert.ok(!http.asked.some((url) => /event-id|cal-someone/.test(url)));
  assert.ok(http.asked.every((url) => /^https:\/\/(luma\.com\/(team|someone)$|api\.lu\.ma\/ics\/get\?entity=calendar&id=cal-)/.test(url)), "subscriptions and public pages only");
  assert.equal(http.asked.length, luma.CALENDARS.length + 3);
  assert.throws(() => luma.calendarOn("<html>challenge</html>"), /missing calendar/);
});

test("an event on two calendars takes the one that says tech", async () => {
  const named = (name) => luma.CALENDARS.find((c) => c.name === name).id;
  const both = [named("Coworking Talleres Palermo"), named("Palermo IA Eventos")];
  const http = site((url) => both.some((id) => url.endsWith(id)) ? feed(entry("b", { title: "Builders Breakfast" })) : feed());
  const { records } = await luma.crawl(http, NOW, null);
  assert.equal(records.length, 1);
  assert.ok(normalize(records[0]), "Palermo IA Eventos");
});

test("Luma stops at a rate limit, and a page that is not a calendar is a failure", async () => {
  let calls = 0;
  const result = await luma.crawl(site(() => { if (++calls > 1) throw error(429); return feed(entry("one")); }), NOW, null);
  assert.equal(calls, 2);
  assert.equal(result.records.length, 1);
  assert.match(result.warning, /429/);
  await assert.rejects(luma.crawl(site(() => "<html>challenge</html>"), NOW, null), /Missing iCalendar/);
});

test("the city pages list runs and dinners too: only a title that says tech stays", async () => {
  const http = site(() => feed(entry("run", { title: "Sunday run", about: "Founders, AI, cloud and blockchain people." }), entry("py")));
  const events = await luma.nearby(http, NOW);
  assert.deepEqual(events.map((e) => e.source_id), ["evt-py"]);
  assert.deepEqual(http.asked, luma.CITIES.map((id) => `https://api.lu.ma/ics/get?entity=discover&id=${id}`));
});

test("what a calendar no longer lists leaves that day, unless a calendar could not be read", async () => {
  const [one, two] = ["one", "two"].map((id) => ({ ...normalize(luma.parse(feed(entry(id)), { name: calendar.name }, NOW)[0]), via: "luma", last_seen: "2026-12-22", first_seen: "2026-12-01" }));
  const directory = [{ status: "active", name: "Alastria", communityUrl: "https://luma.com/alastria" }];
  const read = (failing) => build({ now: NOW, directory, sources: { luma }, previous: { version: 3, events: [one, two], communities: [], sources: {} },
    http: { ...site((url) => { if (failing && url.endsWith(luma.CALENDARS[5].id)) throw error(500); return url.endsWith(luma.CALENDARS[0].id) ? feed(entry("one")) : feed(); }), refused: new Map(), answered: new Set() } });
  assert.deepEqual((await read(false)).events.map((e) => e.url), ["https://luma.com/one"]);
  assert.equal((await read(true)).events.length, 2);
});

test("events that only a person's calendar has are reviewed by hand and keep their id", async () => {
  const mine = reviewed.filter((e) => e.source === "luma");
  assert.equal(mine.length, 6);
  const { events } = await build({ now: new Date("2026-12-27T12:00:00+01:00"), directory: [], sources: { reviewed: { crawl: () => mine.map((e) => ({ ...e, trusted: true })) } } });
  assert.deepEqual(events.map((e) => [e.id, e.city, e.organizer]), [["2e17e85e5a", "Oviedo", null], ["297e5db304", "Barcelona", null], ["02b4396638", "Málaga", "Startup Oasis"], ["9a0f92afad", "Málaga", "Costa del Tech by FJX"], ["39958b56d4", "Madrid", null], ["13ef2742f8", "La Orotava", null]]);
});

test("Exponential's page gives the event without its guests and without asking Luma", async () => {
  const upcoming = [{ id: "evt-1", href: "https://lu.ma/abc", name: "[Exponential Meetup] Python en Vigo", city: "Vigo", day: "9", monthShort: "Jan", year: "2027", time: "12:30PM", guests: [{ id: "usr-1", name: "Jane Roe" }] },
    { id: "evt-2", href: "https://lu.ma/lis", name: "Lisbon", city: "Lisbon", day: "9", monthShort: "Jan", year: "2027", time: "7:00PM" }];
  const html = `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ upcoming, past: [] }))}])</script>`;
  const http = site(() => html);
  assert.deepEqual(await exponential.crawl(http), [{ source: "exponential", source_id: "evt-1", title: "[Exponential Meetup] Python en Vigo", url: "https://luma.com/abc",
    start: "2027-01-09T12:30:00+01:00", end: null, city: "Vigo", online: false, organizer: "Exponential Fellowship" }]);
  assert.deepEqual(http.asked, ["https://www.goexponential.org/events"]);
  assert.throws(() => exponential.parse("<html></html>"), /Missing Exponential/);
});
