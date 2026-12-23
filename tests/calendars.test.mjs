import { test } from "node:test";
import assert from "node:assert/strict";
import { entries } from "../lib/ical.mjs";
import { crawl } from "../lib/sources/msug.mjs";
import { cityIn, isTech, typeOf } from "../api/_events.js";
import { parse as ote } from "../lib/sources/ote.mjs";
import { channel } from "../lib/sources/posts.mjs";
import { record } from "../lib/sources/confsites.mjs";
import { completeDeadlines } from "../lib/deadlines.mjs";

test("TEDx attached to a place, and community conferences with Hack in their name", () => {
  for (const text of ["TEDxMadrid", "TEDx Barcelona 2027 Conference", "TEDxRúa"]) {
    assert.equal(typeOf(text), "tedx");
    assert.ok(isTech(text));
  }
  assert.equal(typeOf("Hackén 2027", "conference"), "conference");
  assert.equal(typeOf("Developers Day", "hackathon"), "hackathon");
  assert.equal(typeOf("HackUDC"), "hackathon");
});

test("calendar dates distinguish UTC, Madrid and inclusive all-day ends", () => {
  const feed = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20270501\nDTEND:20270503\nEND:VEVENT\n" +
    "BEGIN:VEVENT\nDTSTART:20270101T170000Z\nSTATUS:CANCELLED\nEND:VEVENT\nEND:VCALENDAR";
  assert.deepEqual(entries(feed).map(({ start, end }) => [start, end]), [["2027-05-01", "2027-05-02"]]);
  assert.throws(() => entries("<html>error</html>"));
});

test("Microsoft groups link back to the original, respect UTC and mark online separately", async () => {
  const feed = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:conf@microsoftusergroups.es\nSUMMARY:.NET Conf (DotNetters Zaragoza)\n" +
    "DTSTART:20270122T163000Z\nLOCATION:ETOPIA\nEND:VEVENT\nBEGIN:VEVENT\nUID:other\nSUMMARY:Azure (Madrid)\n" +
    "DTSTART:20270122T233000Z\nLOCATION:Online event\nEND:VEVENT\nEND:VCALENDAR";
  const http = { text: async (url) => url.includes(".ics?") ? feed :
    '<a href="/archive/conf/net">Abrir</a><a href="https://meetup.com/group/events/12/">Abrir página original</a>' };
  const [event, virtual] = await crawl(http);
  assert.deepEqual([event.title, event.organizer, event.city, event.start, event.register_url],
    [".NET Conf", "DotNetters Zaragoza", "Zaragoza", "2027-01-22T16:30:00Z", "https://meetup.com/group/events/12/"]);
  assert.ok(virtual.online && !virtual.city && !virtual.register_url);
  assert.match(virtual.url, /date=2027-01-23&event=other/);
});

test("international OpenTechEvents listings keep Spain, price, coordinates and timed CFP", () => {
  const event = { name: "Kotlin Sevilla", startDate: "2027-10-10", url: "https://conf.example",
    offers: [{ price: 90, currency: "EUR" }, { price: 44, currency: "EUR" }],
    cfp: { url: "https://cfp.example", opensAt: "2027-02-01", closesAt: "2027-04-04T20:00:00Z" } };
  const events = ["ES", "BE", undefined].map((country) => ({ ...event,
    location: { address: { country, locality: "Sevilla, España" }, geo: { lat: 37.39, lon: -5.99 } } }));
  const found = ote({ events }, "confwatch");
  assert.equal(found.length, 1);
  const [e] = found;
  assert.deepEqual([e.city, e.lat, e.price_min, e.currency, e.cfp_start, e.cfp_end],
    ["Sevilla", 37.39, 44, "EUR", "2027-02-01", "2027-04-04T20:00:00Z"]);
  const priced = (...offers) => ote({ events: [{ ...events[0], offers: offers.map(([name, price]) => ({ name, price, currency: "EUR" })) }] }, "confwatch")[0].price_min;
  assert.equal(priced(["Conference Pass", 109], ["Conference Pass, grupo de 3 o más", 93], ["Entrada de estudiante", 30]), 109, "the price for anybody");
  assert.equal(priced(["Student", 30]), 30);
});

test("current directory locations apply to conference pages and announcements", () => {
  const group = { name: "JS Galicia", locations: [{ name: "Vigo, Galicia", latLon: { lat: 42, lon: -8 } }] };
  assert.equal(record(group, "15 de mayo de 2027", "2026-12-01").city, "Vigo");
  assert.equal(channel(group, "js").lat, 42);
  group.locations.push({ name: "A Coruña" });
  assert.equal(channel(group, "js").location, null);
});

test("a touring conference needs a Spanish venue for the new edition", () => {
  const group = { name: "Tour", locations: [{ name: "Itinerante" }] };
  const check = (html) => record(group, html + " April 27–29, 2027", "2026-12-01");
  assert.equal(check("New York City"), null);
  assert.equal(check("Madrid").city, "Madrid");
  assert.equal(check("Madrid or Barcelona"), null);
  const schema = { startDate: "2027-04-27", location: { address: { addressCountry: "US" } } };
  assert.equal(check('<script type="application/ld+json">' + JSON.stringify(schema) + "</script> Madrid"), null);
  assert.equal(cityIn("Carrer d'Enric Granados, 77, 08008 Barcelona, España"), "Barcelona");
  assert.equal(cityIn("Castilla y León"), null);
});

test("members' meetings link to the public series instead of the opaque event identifier", () => {
  const meeting = { id: "https://example.org/not-a-page", name: "Encuentro mensual de Community Builders",
    partOf: { name: "Encuentro mensual de Community Builders", url: "https://example.org/series" },
    eligibility: { type: "members-only", url: "https://example.org/faq" }, startDate: "2027-02-01", attendanceMode: "online" };
  const records = ote({ events: [meeting, { ...meeting, status: "cancelled" }] }, "communitybuilders", false);
  assert.equal(records.length, 1);
  const [e] = records;
  assert.deepEqual([e.source_id, e.url, e.register_url, e.registration, e.trusted],
    [meeting.id, meeting.partOf.url, meeting.eligibility.url, "members_only", true]);
});

test("a Sessionize speaker reminder can resolve a conflict for the exact call only", async () => {
  const item = { cfp_url: "https://sessionize.com/testing/", cfp_conflict: true, date: "2027-02-20" };
  const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nLOCATION:https://sessionize.com/testing\nDTSTART:20270117T225900Z\n" +
    "DTEND:20270117T225900Z\nSUMMARY:Example: deadline to submit a session\nEND:VEVENT\nEND:VCALENDAR";
  const wrong = { ...item, cfp_url: "https://sessionize.com/other/" }, foreign = { ...item, cfp_url: "https://example.com" };
  const urls = [];
  await completeDeadlines([wrong, foreign, item], { text: async (url) => { urls.push(url); return ics; } });
  assert.equal(urls.length, 2);
  assert.equal(item.cfp_deadline_source, "https://sessionize.com/add-to-calendar/cfs/testing");
  assert.equal(item.cfp_end, "2027-01-17T22:59:00Z");
  assert.ok(wrong.cfp_conflict && foreign.cfp_conflict && !item.cfp_conflict);
});
