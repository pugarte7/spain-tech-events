import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { catalan, coddii, edition, PAGES, regional, seminar, seminars } from "../lib/sources/campus.mjs";
import * as symposium from "../lib/sources/symposium.mjs";
import * as uned from "../lib/sources/uned.mjs";
import { dedupe, normalize } from "../scripts/events.mjs";

const today = "2026-12-23", now = new Date("2026-12-23T09:00:00Z");
const sample = name => readFileSync(new URL(`fixtures/audit-hackathons/${name}`, import.meta.url), "utf8");
const pages = JSON.parse(sample("campus.json"));
const page = host => PAGES.find(([url]) => url.includes(host));
const brief = e => [e.date, e.end?.slice(0, 10) ?? null, e.city, e.region, e.type];

test("Symposium keeps dated tech events, not doctoral training, term-long clubs or a contest without its day", () => {
  const found = symposium.listed(sample("symposium.ics"), today);
  assert.deepEqual(found.map(e => e.id), ["157002", "164212"]);
  assert.equal(symposium.listed(sample("symposium.ics"), "2027-06-01").length, 0);
  assert.throws(() => symposium.listed("<html>", today), /Missing iCalendar feed/);
});

test("a Symposium contest at three campuses lists the three towns and drops file hashes", () => {
  const portal = symposium.PORTALS.find(([host]) => host === "eventos.uclm.es");
  const event = normalize(symposium.detail(sample("symposium-event.html"), portal, { id:"157002" }));
  assert.deepEqual(event.cities, ["Talavera de la Reina", "Ciudad Real", "Albacete"]);
  assert.deepEqual([event.date, event.end.slice(0, 10), event.region, event.type, event.free], ["2027-02-17", "2027-02-25", "CM", "hackathon", true]);
  assert.match(event.url, /^https:\/\/eventos\.uclm\.es\/157002\/detail\//);
  assert.doesNotMatch(event.description, /getFiles|<!--/);
});

test("a short Symposium notice uses what the calendar says", () => {
  const portal = symposium.PORTALS.find(([host]) => host === "eventos.uc3m.es");
  const entry = symposium.listed(sample("symposium.ics"), today).find(e => e.id === "164212");
  const event = normalize(symposium.detail(sample("symposium-notice.html"), portal, entry));
  assert.deepEqual(brief(event), ["2027-04-20", "2027-04-20", "Getafe", "MD", "competition"]);
  assert.throws(() => symposium.detail("<html></html>", portal, entry), /Missing eventos\.uc3m\.es event/);
});

test("Symposium reads the town of an address, never the one in a university's name", () => {
  const town = symposium.townOf;
  assert.equal(town("C. de Pérez del Toro, 1, 35002 Las Palmas de Gran Canaria, Las Palmas, Spain", "MD"), "Las Palmas de Gran Canaria");
  assert.equal(town("Centro Internacional del Español (CIE-USAL), Calle Zamora, Salamanca, España", "CL"), "Salamanca");
  assert.equal(town("IES Marqués de Comares, Calle Juego de Pelota, Lucena, España", "AN"), "Lucena");
  assert.equal(town("Universidad Carlos III de Madrid: Campus de Leganés", "MD"), "Leganés");
  assert.equal(town("Universidad Carlos III de Madrid: Parque Científico", "MD"), null);
});

test("Symposium survives a portal that fails and says which", async () => {
  const http = { text:async (url, headers) => {
    assert.equal(headers["user-agent"], "events-index-bot/1.0");
    if (url.includes("eventos.uclm.es/ics")) return sample("symposium.ics").replace(/BEGIN:VEVENT(?:(?!END:VEVENT)[\s\S])*Gymkana[\s\S]*?END:VEVENT/, "");
    if (url === "https://eventos.uclm.es/157002") return sample("symposium-event.html");
    if (url.includes(".ics") && !url.includes("eventos.uma.es")) return "BEGIN:VCALENDAR\nEND:VCALENDAR";
    throw Object.assign(new Error("503"), { status:503 });
  } };
  const result = await symposium.crawl(http, now);
  assert.equal(result.records.length, 1);
  assert.match(result.warning, /1 portals failed \(eventos\.uma\.es/);
});

test("UNED keeps short computing workshops with the town of the centre", () => {
  const events = uned.activities(sample("uned.html"), today).map(normalize);
  assert.deepEqual(events.map(brief), [
    ["2027-02-19", "2027-02-20", "A Rúa", "GA", "workshop"],
    ["2027-03-09", "2027-03-11", null, null, "workshop"],
    ["2027-01-11", "2027-01-22", null, null, "workshop"],
  ]);
  assert.deepEqual(events.map(e => e.online), [false, true, true]);
  assert.throws(() => uned.activities("<html>", today), /Missing UNED calendar/);
});

test("UNED dates borrow the month and year only from the same sentence", () => {
  assert.deepEqual(uned.dates("del 13 al 27 de enero de 2027"), ["2027-01-13", "2027-01-27"]);
  assert.deepEqual(uned.dates("del 1 de diciembre de 2026 al 30 de marzo de 2027"), ["2026-12-01", "2027-03-30"]);
  assert.deepEqual(uned.dates("del 15 de enero al 6 de febrero de 2027"), ["2027-01-15", "2027-02-06"]);
  assert.deepEqual(uned.dates("14 de enero de 2027"), ["2027-01-14", "2027-01-14"]);
  assert.equal(uned.dates("enero de 2027"), null);
});

test("contest pages give the event's date, not the sign-up deadline or the semifinals", () => {
  const eurobot = edition(pages.eurobot, today, page("eurobot")).map(normalize);
  assert.deepEqual(eurobot.map(brief), [
    ["2027-04-15", "2027-04-17", "Alcalá de Henares", "MD", "competition"],
    ["2027-05-13", "2027-05-15", "Alcalá de Henares", "MD", "competition"],
  ]);
  assert.deepEqual(edition(pages.asti, today, page("asti")).map(normalize).map(brief), [["2027-04-17", "2027-04-17", "Burgos", "CL", "competition"]]);
  assert.deepEqual(edition(pages.cadiz, today, page("uca.es")).map(normalize).map(brief), [["2027-02-19", "2027-02-19", "Puerto Real", "AN", "competition"]]);
  // A page that moves elsewhere loses its town; one without a date gives nothing.
  assert.equal(edition(pages.cadiz.replace("Puerto Real", "Jerez"), today, page("uca.es"))[0].city, null);
  assert.equal(edition(pages.asti, "2027-05-01", page("asti")).length, 0);
  assert.throws(() => edition("<html>", today, page("asti")), /Missing astichallenge\.com calendar/);
});

test("the Catalan olympiad takes its year from the heading", () => {
  const events = catalan(pages.oicat, today).map(normalize);
  assert.deepEqual(events.map(e => [e.date, e.city, e.region, e.online]), [["2027-01-16", null, "CT", true], ["2027-02-13", "Tarragona", "CT", false]]);
  assert.equal(catalan("oiCat Properament", today).length, 0);
});

test("AdaByron regionals name every host town and stay empty until dated", () => {
  const [event] = regional(pages.adabyron, "2026-01-10", "clm", "https://ada-byron.es/2026/reg/clm/").map(normalize);
  assert.deepEqual([event.title, event.date, event.region], ["AdaByron 2026 · Regional Castilla-La Mancha", "2026-03-10", "CM"]);
  assert.deepEqual(event.cities, ["Albacete", "Ciudad Real", "Talavera de la Reina"]);
  assert.equal(regional("<title>AdaByron</title> ¡Estamos en ello!", today, "clm", "x").length, 0);
});

test("the deans' calendar skips the students' assembly", () => {
  assert.deepEqual(coddii(pages.coddii).map(normalize).map(brief), [
    ["2027-04-12", "2027-04-12", "Málaga", "AN", "conference"],
    ["2027-06-02", "2027-06-04", "La Laguna", "CN", "conference"],
  ]);
  assert.throws(() => coddii({}), /Missing CODDII calendar/);
});

test("the Rioja seminar is read from its own page", () => {
  const urls = seminars(pages.seminars);
  assert.deepEqual(urls, ["https://www.unirioja.es/actividades/sistemas-cognitivos-fundamentos-y-estado-del-arte/"]);
  const [event] = seminar(pages.seminar, today, urls[0]).map(normalize);
  assert.deepEqual([event.start, event.city, event.region, event.type, event.free], ["2027-01-12T11:00:00+01:00", "Logroño", "RI", "talk", true]);
  assert.equal(seminar(pages.seminar, "2027-01-13", urls[0]).length, 0);
});

test("an edition number does not make a second event", () => {
  const event = { source:"symposium", title:"10º EmpleaTECH 2027", url:"https://agenda.madrimasd.org/164675/detail/x.html", start:"2027-01-20T09:00:00", city:"Madrid", trusted:true };
  const listing = { source:"startupjobs", title:"EmpleaTECH 2027", url:"https://www.startupjobs.es/eventos/6259-empleatech-2027", start:"2027-01-20", city:"Madrid", trusted:true };
  assert.equal(dedupe([normalize(event), normalize(listing)]).length, 1);
  assert.equal(dedupe([normalize(event), normalize({ ...listing, title:"IA Lab 2027" })]).length, 2);
});
