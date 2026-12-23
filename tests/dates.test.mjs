import test from "node:test";
import assert from "node:assert/strict";
import * as developersevents from "../lib/sources/developersevents.mjs";
import * as luma from "../lib/sources/luma.mjs";
import { feed, names } from "../lib/sources/ote.mjs";
import { conferenceRadar } from "../lib/sources/research.mjs";

const conference = (id, name, startDate, over = {}) => ({ id, name, startDate, url: `https://${id}.test/`, timezone: "Europe/Madrid", attendanceMode: "in-person",
  location: { venue: "Palacio Euskalduna, Bilbao, Spain", address: { locality: "Bilbao", country: "ES" } }, partOf: { type: "series" }, ...over });

test("a page names a day in Spanish, Catalan or English, alone or in a range", () => {
  for (const [html, date] of [["15–17 September 2027", "2027-09-15"], ["TICKETS 18th - 20th OCT 2027", "2027-10-18"], ["Entre el 9 y el 11 de abril de 2027", "2027-04-09"],
    ["Próxima edición 25 - 28 Marzo 2027", "2027-03-25"], ["March 15-18, 2027", "2027-03-15"], ["16th – 17th JUNE’27", "2027-06-16"], ["20 · 21 · 22 octubre 2027", "2027-10-20"], ["12 de març de 2027", "2027-03-12"]])
    assert.equal(names(`<p>${html}</p>`, date), true, html);
  for (const [html, date] of [["Madrid, septiembre de 2027 (previsión). Abre el 14.", "2027-09-14"], ["Vigo 17 y 18 de abril de 2026", "2027-04-17"], ["17 de abril de 2026. Nos vemos en 2027", "2027-04-17"]])
    assert.equal(names(`<p>${html}</p>`, date), false, html);
});

test("ConfWatch: a tentative day needs the conference's own page, and a pre-event is not at the main venue", async () => {
  const events = [conference("nsspain", "NSSpain 2027", "2027-09-15", { status: "tentative" }), conference("kernel", "KERNEL PANIC! 2027", "2027-09-14", { status: "tentative" }),
    conference("vicon", "viCON 2027", "2027-04-16", { description: "Cybersecurity Conference 2026, Vigo." }), conference("sure", "Bilbao Conf 2027", "2027-05-05"),
    conference("previa", "Bilbostack 2027 — La Previa", "2027-01-29", { partOf: { type: "multipart" } }), conference("bilbostack", "Bilbostack 2027 — Bilbostack 2027", "2027-01-30", { partOf: { type: "multipart" } })];
  const pages = { "https://nsspain.test/": "15–17 September 2027", "https://kernel.test/": "Madrid, septiembre de 2027 (previsión)", "https://vicon.test/": "17 y 18 de abril de 2026" };
  const records = await feed("confwatch", "https://list.test").crawl({ json: async () => ({ events }), text: async (url) => {
    if (!pages[url]) throw new Error("not asked for: " + url);
    return pages[url];
  } });
  assert.deepEqual(records.map((e) => [e.title, e.venue]), [["NSSpain 2027", "Palacio Euskalduna, Bilbao, Spain"], ["Bilbao Conf 2027", "Palacio Euskalduna, Bilbao, Spain"],
    ["Bilbostack 2027 — La Previa", null], ["Bilbostack 2027", "Palacio Euskalduna, Bilbao, Spain"]]);
});

test("a call for speakers open all year is not an event", () => {
  const listed = (name) => ({ name, country: "Spain", city: "Albacete", hyperlink: "https://example.org", date: [Date.parse("2026-12-31")] });
  assert.deepEqual(developersevents.parse([listed("Eventos Albacete 2026"), listed("Albacete Tech Day")]).map((e) => e.title), ["Albacete Tech Day"]);
});

test("a Luma event that closes months later keeps its day and loses the end", () => {
  const entry = (end_at) => ({ event: { api_id: "evt-1", url: "ffx", name: "Founders", start_at: "2027-02-24T08:30:00.000Z", end_at, visibility: "public", location_type: "offline", geo_address_info: { country_code: "ES", city: "Barcelona" } } });
  assert.equal(luma.record(entry("2027-12-09T18:30:00.000Z")).end, null);
  assert.equal(luma.record(entry("2027-02-24T18:30:00.000Z")).end, "2027-02-24T18:30:00.000Z");
});

test("a conference is linked to the page of its edition when the society's own shows another", () => {
  const [event] = conferenceRadar({ venues: [{ name: "PERSUASIVE", full_name: "Persuasive Technology", website: "https://persuasivetech.org/",
    conference: { start: "2027-03-15", end: "2027-03-18", estimated: false, location: "Santiago de Compostela, Spain" } }] }, "2027-01-01");
  assert.equal(event.url, "https://2027.persuasivetech.org/");
});
