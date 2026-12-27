import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalize, dedupe } from "../scripts/events.mjs";
import * as congresses from "../lib/sources/congresses.mjs";
import * as venues from "../lib/sources/venues.mjs";
import * as research from "../lib/sources/research.mjs";

const TODAY = "2026-12-23", NOW = new Date("2026-12-23T12:00:00Z");
const sample = name => readFileSync(new URL(`fixtures/audit-congresos/${name}`, import.meta.url), "utf8");
const json = name => JSON.parse(sample(name));
const page = url => congresses.PAGES.find(p => p.url === url);
const facts = events => events.map(e => [e.title, e.start, e.end, e.city]);
/** A client that serves these pages; a number is the error of that page. */
const web = pages => {
  const text = async url => {
    const found = Object.entries(pages).find(([part]) => url.includes(part))?.[1] ?? 404;
    if (typeof found === "number") throw Object.assign(new Error(`${found} ${url}`), { status:found });
    return found;
  };
  return { text, json:async url => JSON.parse(await text(url)) };
};

test("span reads the dates congresses write, in four languages", () => {
  for (const [written, expected] of [
    ["9 - 10 SEPT 2027", ["2027-09-09", "2027-09-10"]],
    ["May 6–8, 2027", ["2027-05-06", "2027-05-08"]],
    ["6 al 7 de octubre de 2027", ["2027-10-06", "2027-10-07"]],
    ["26 octubre - 5 noviembre 2027", ["2027-10-26", "2027-11-05"]],
    ["June 30 - July 2, 2027", ["2027-06-30", "2027-07-02"]],
    ["27 i 28 d'abril 2027", ["2027-04-27", "2027-04-28"]],
    ["11 mayo 2027", ["2027-05-11", "2027-05-11"]],
  ]) assert.deepEqual(congresses.span(written), expected, written);
});

test("span gives nothing when a date is incomplete or impossible", () => {
  for (const written of ["mayo 2027", "6-8 May", "31 de febrero de 2027", "20-18 mayo 2027", "2027", ""])
    assert.equal(congresses.span(written), null, written);
});

test("a congress needs its date and its place in the expected sentence", () => {
  const greencities = page("https://greencities.fycma.com/");
  const html = date => `<h1>Greencities</h1><p>Save the date</p><p>Greencities 2027 se celebrará del <b>${date}</b></p><footer>29006 Málaga</footer>`;
  assert.deepEqual(facts([congresses.announced(greencities, html("6 al 7 de octubre de 2027"), TODAY)]), [["Greencities 2027", "2027-10-06", "2027-10-07", "Málaga"]]);
  assert.equal(congresses.announced(greencities, html("6 al 7 de octubre de 2027").replace("Málaga", "Lisboa"), TODAY), null, "another city");
  assert.equal(congresses.announced(greencities, html("7 al 8 de octubre de 2026"), TODAY), null, "past edition");
  assert.equal(congresses.announced(greencities, html("próximo otoño de 2027"), TODAY), null, "no day");
  assert.equal(congresses.announced(greencities, "<p>29006 Málaga</p><p>Envía tu propuesta hasta el 6 de mayo de 2027</p>", TODAY), null, "a deadline is not the event");
});

test("a congress that writes the year before the days is read too", () => {
  const html = "<h2>TLP Tenerife 2027</h2> <p>Del 14 al 18 de julio</p> <p>+ 1000 laneros</p> <p>Recinto Ferial de Tenerife</p>";
  assert.deepEqual(facts([congresses.announced(page("https://www.tlptenerife.com/"), html, TODAY)]), [["TLP Tenerife 2027", "2027-07-14", "2027-07-18", "Santa Cruz de Tenerife"]]);
});

test("TechMeetups keeps only the job fairs held in Spain, with their hours", () => {
  const [fair, ...rest] = congresses.jobFairs(json("techmeetups.json"));
  assert.equal(rest.length, 0);
  assert.equal(fair.title, "Valencia Job Fair");
  assert.deepEqual([fair.start, fair.end, fair.venue], ["2027-05-06T18:00:00", "2027-05-06T21:00:00", "Hotel ILUNION Valencia 4"]);
  assert.equal(normalize({ ...fair, source:"congresses", country:"ES", trusted:true }).city, "Valencia");
  assert.throws(() => congresses.jobFairs({}), /Missing TechMeetups calendar/);
});

test("the congress crawl survives pages that are down and reports them", async () => {
  const { records, warning } = await congresses.crawl(web({ "greencities.fycma.com":"<p>Greencities 2027 se celebrará del 6 al 7 de octubre de 2027</p><p>29006 Málaga</p>",
    "techmeetups.com":sample("techmeetups.json"), "offf.barcelona":503 }), NOW);
  assert.equal(records.length, 2);
  assert.ok(records.every(r => normalize(r)), "the index accepts them all");
  assert.ok(records.every(r => r.source === "congresses" && r.source_id && /^https:/.test(r.url)));
  assert.match(warning, /1 failed.*503/);
});

test("Fira de Barcelona: title, days, hall and the fair's own site", () => {
  const all = venues.fira(sample("fira.html"));
  assert.deepEqual(facts(all), [
    ["Tomorrow.Mobility World Congress", "2027-11-02", "2027-11-04", "Barcelona"],
    ["Shoptalk Europe", "2027-06-01", "2027-06-03", "Barcelona"],
    ["Barcelona Bridal Fashion Week", "2027-04-14", "2027-04-18", "Barcelona"],
  ]);
  assert.equal(all[0].url, "https://www.tomorrowmobility.com/");
  assert.deepEqual(all.filter(e => venues.wanted(e.title)).map(e => e.title), ["Tomorrow.Mobility World Congress", "Shoptalk Europe"]);
});

test("BEC: the year comes from the card's month, and both must agree", () => {
  const html = sample("bec.html");
  assert.deepEqual(facts(venues.bec(html)), [
    ["Euskal Encounter 35", "2027-07-22", "2027-07-25", "Barakaldo"],
    ["BeDIGITAL 2027", "2027-02-23", "2027-02-25", "Barakaldo"],
    ["Expovacaciones 2027", "2027-05-07", "2027-05-09", "Barakaldo"],
  ]);
  assert.equal(venues.bec(html.replace("22 Jul - 25 Jul", "22 Ago - 25 Ago")).length, 2);
});

test("IFEMA and FYCMA publish structured calendars", () => {
  assert.deepEqual(facts(venues.ifema(sample("ifema.html"))), [["Matelec", "2027-11-16", "2027-11-18", "Madrid"], ["Global Mobility Call", "2028-06-06", "2028-06-08", "Madrid"]]);
  const fycma = venues.tribe("Málaga", "FYCMA")(json("fycma.json"));
  assert.deepEqual(fycma.map(e => [e.title, e.start, e.url]), [
    ["H&T, Salón de Innovación en Hostelería", "2027-02-08", "https://www.salonhyt.com"],
    ["Foro Transfiere", "2027-03-10", "https://www.forotransfiere.com"],
    ["AOTEC27", "2027-04-29", "https://feria.aotec.es/"],
  ]);
  assert.throws(() => venues.tribe("Málaga", "FYCMA")({}), /Missing FYCMA calendar/);
});

test("only the fairs that say tech in their title are kept", () => {
  for (const title of ["Foro Transfiere", "AOTEC27", "Matelec", "Euskal Encounter 35", "SAGA Barcelona Game Fest", "Global Mobility Call", "Advanced Machine Tools", "WordCamp Europe 2027"]) assert.ok(venues.wanted(title), title);
  for (const title of ["H&T, Salón de Innovación en Hostelería", "Expovacaciones 2027", "Barcelona Tattoo Expo", "Steel Tech", "Martita de Graná – Marta Attack!", "Feria del Vehículo de Ocasión"]) assert.ok(!venues.wanted(title), title);
});

test("a venue whose calendar comes back empty is a warning, not a quiet day", async () => {
  const http = web({ "firabarcelona.com":sample("fira.html"), "bilbaoexhibitioncentre.com":"<html></html>", "ifema.es":sample("ifema.html"), "fycma.com":sample("fycma.json") });
  const { records, warning } = await venues.crawl(http, NOW);
  assert.deepEqual(records.map(r => r.title), ["Tomorrow.Mobility World Congress", "Shoptalk Europe", "Matelec", "Global Mobility Call", "Foro Transfiere", "AOTEC27"]);
  assert.match(warning, /1 failed/);
});

test("paper lists: only editions in Spain, with the date of the conference", () => {
  const [sat] = research.ccfddl(sample("ccfddl.yml"), TODAY);
  assert.deepEqual([sat.title, sat.start, sat.end, sat.city, sat.url, sat.cfp_end], ["SAT 2027 · International Conference on Theory and Applications of Satisfiability Testing", "2027-07-05", "2027-07-09", "Barcelona", "https://satisfiability.org/SAT27/", "2027-02-22"]);
  assert.equal(research.ccfddl(sample("ccfddl.yml"), TODAY).length, 1);
  assert.deepEqual(facts(research.venueRadar(sample("venue-radar.yml"), TODAY)), [["CogSci 2027 · Annual Meeting of the Cognitive Science Society", "2027-07-28", "2027-07-31", "Bilbao"]]);
});

test("conference-radar: no projected dates, no whole-week workshops, none of the series left out", () => {
  const list = json("conference-radar.json");
  assert.deepEqual(facts(research.conferenceRadar(list, TODAY)), [["IEEE WFCS 2027 · IEEE International Conference on Factory Communication Systems", "2027-04-20", "2027-04-23", "Bilbao"]]);
  list.venues[0].conference.estimated = true;
  assert.deepEqual(research.conferenceRadar(list, TODAY), []);
  assert.throws(() => research.conferenceRadar({}, TODAY), /Missing conference-radar list/);
});

test("a paper list that changes its format is reported and the rest is kept", async () => {
  const http = web({ "ccfddl.com":"<html></html>", "venue-radar":sample("venue-radar.yml"), "conference-radar":sample("conference-radar.json") });
  const { records, warning } = await research.crawl(http, NOW);
  assert.deepEqual(records.map(r => r.city), ["Bilbao", "Bilbao"]);
  assert.match(warning, /1 failed.*Missing ccfddl\.com conference list/);
  assert.ok(records.every(r => normalize(r)));
});

test("a conference found in two lists is one event", () => {
  const radar = { venues:[{ name:"SAT", full_name:"Theory and Applications of Satisfiability Testing", type:"conference", website:"https://satisfiability.org/SAT27/",
    conference:{ start:"2027-07-05", end:"2027-07-09", location:"Barcelona, Spain", estimated:false } }] };
  const both = [...research.ccfddl(sample("ccfddl.yml"), TODAY), ...research.conferenceRadar(radar, TODAY)].map(normalize);
  assert.equal(both.length, 2);
  assert.equal(dedupe(both.map(e => ({ ...e, last_seen:TODAY }))).length, 1);
});

test("workshops inside a listed conference are not events of their own", () => {
  const event = (title, city, start, end, url = "https://example.org/") => ({ title, city, start, end, url });
  const list = [event("CAiSE 2027 · Conference on Information Systems", "Sevilla", "2027-06-07", "2027-06-11"),
    event("GenSyn 2027 · Workshop on Synthetic Datasets", "Sevilla", "2027-06-07", "2027-06-08"),
    event("AMEST 2027 · Workshop on Maintenance", "Sevilla", "2027-04-07", "2027-04-09"),
    event("BPMDS 2027 · Working Conference", "Sevilla", "2027-06-07", "2027-06-08"),
    event("PDP 2027 · Parallel Processing", "Barcelona", "2027-03-17", "2027-03-19", "https://pdp2027.org/"),
    event("HPCMS 2027 · Modelling and Simulation", "Barcelona", "2027-03-17", "2027-03-19", "https://research.ac.upc.edu/PDP2027/hpcms.html")];
  assert.deepEqual(research.standalone(list).map(e => e.title.split(" ")[0]), ["CAiSE", "AMEST", "BPMDS", "PDP"]);
});
