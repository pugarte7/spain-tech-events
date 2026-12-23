import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build, normalize } from "../scripts/events.mjs";
import * as congresses from "../lib/sources/congresses.mjs";
import * as eventbrite from "../lib/sources/eventbrite.mjs";
import { SOURCES } from "../lib/sources/index.mjs";
import * as ownpages from "../lib/sources/ownpages.mjs";

const NOW = new Date("2026-12-23T09:00:00Z");
const pages = JSON.parse(readFileSync(new URL("fixtures/ownpages/pages.json", import.meta.url), "utf8"));
const web = (own = pages) => ({ text:async (url) => {
  if (own[url] === undefined) throw Object.assign(new Error(`404 ${url}`), { status:404 });
  return own[url];
} });

test("organisers' own calendars give the events they sell elsewhere", async () => {
  const records = await ownpages.crawl(web(), NOW);
  const events = records.map((r) => normalize(r));
  assert.ok(events.every(Boolean), "the index accepts them all");
  const brief = Object.fromEntries(events.map((e) => [`${e.date} ${e.title}`, [e.start.slice(11, 16), e.city, e.price_min]]));
  assert.deepEqual(brief["2027-01-08 Bitcanario · Taller: El Red Lightning"], ["11:00", null, null]);
  assert.ok(!Object.keys(brief).some((title) => /Walk/.test(title)), "a walk is not a tech event");
  assert.deepEqual(brief["2027-01-21 InnoDay madri+d: Inteligencia Artificial"], ["", "Madrid", null]);
  assert.deepEqual(brief["2027-01-13 AI Circle | Your monthly AI exchange in Palma"], ["19:00", "Palma", null]);
  assert.deepEqual(brief["2027-05-13 International Search Summit"], ["", "Barcelona", 145]);
  assert.deepEqual(brief["2027-01-27 ISTQB Foundation Training in Barcelona"], ["", "Barcelona", 1180]);
  assert.ok(events.some((e) => /VISIOON/.test(e.title) && e.city === "Alicante" && e.start.includes("T18:30") && e.free));
  assert.ok(events.every((e) => e.date >= "2026-12-23" && !/eventbrite/.test(e.url)));
  assert.ok(events.filter((e) => /ISTQB/.test(e.title)).every((e) => e.training));
});

test("a calendar that changes its page is reported, and the others go on", async () => {
  const { records, warning } = await ownpages.crawl(web({ ...pages, "https://madrimasd.org/innodays-madrid":"<html>Mantenimiento</html>" }), NOW);
  assert.ok(records.length > 5);
  assert.match(warning, /1 failed.*Missing InnoDays table/);
});

test("yearly congresses are read from their own sentence", () => {
  for (const [part, html, expected] of [
    ["qubevents", "NextGen Payments & RegTech Forum 6 MAY 2027 | W Hotel - Barcelona, Spain REGISTER HERE", ["2027-05-06", "2027-05-06"]],
    ["iccbdc", "ICCBDAI 2027. It'll be held at University of Alcalá, Madrid, Spain during July 1-3, 2027 . Since 2017", ["2027-07-01", "2027-07-03"]],
    ["ecosystem", "ATTEND ECOSYSTEM SUMMIT 2027 15–17 September 2027 Norrsken House, Barcelona", ["2027-09-15", "2027-09-17"]],
    ["conferenzia", "AI Technology Summit 21st - 22nd October 2027 / Barcelona, Spain Register now", ["2027-10-21", "2027-10-22"]],
    ["ai-day", "AI Day @Bcombinator 4th edition Date Jueves 25 nov. 2027 Time 10:00 – 18:00 h", ["2027-11-25", "2027-11-25"]],
    ["aifilmfest", "AI Filmfest a three-day live event in Málaga (Spain) from April 16 to 18, 2027 .", ["2027-04-16", "2027-04-18"]],
    ["qexpo", "Kursaal, San Sebastián May 3–5, 2027", ["2027-05-03", "2027-05-05"]],
    ["globalgamesforum", "InterContinental Barcelona Events Barcelona - 9-10 February 2027 Cyprus - 14-15 April 2027", ["2027-02-09", "2027-02-10"]],
  ]) {
    const found = congresses.announced(congresses.PAGES.find((p) => p.url.includes(part)), `<p>${html}</p>`, "2026-12-23");
    assert.deepEqual([found?.start, found?.end], expected, part);
  }
});

test("what is not a tech event leaves Eventbrite's list, also from an earlier day", async () => {
  const event = (title, id) => ({ title, url:`https://www.eventbrite.es/e/${id}` });
  for (const title of ["Tech and Business Networking | Elevating Your Potential - Sevilla", "The Spark Salon for New Adults (ages 15-21)", "Banca, Geopolítica e IA: Qué Mirar Antes de Invertir",
    "Título oficial GRATUITO en Programación", "ISTQB® Foundation Training Course Madrid (in English, 3 days)"]) assert.equal(eventbrite.keepsEvent(event(title, "x-1")), false, title);
  for (const title of ["AI Filmmakers Meetup", "¿Y SI MAÑANA TE HACKEAN?", "Riesgos geopolíticos y ciberataques", "Inteligencia artificial de alto rendimiento en GPU"]) assert.ok(eventbrite.keepsEvent(event(title, "x-2")), title);
  assert.equal(eventbrite.keepsEvent(event("Artificial Intelligence Networking", "networking-tickets-1975223987117")), false, "called off");
  const kept = (title, id) => ({ ...normalize({ source:"eventbrite", source_id:id, ...event(title, `x-${id}`), start:"2027-02-01", city:"Madrid", trusted:true }), via:"eventbrite", last_seen:"2026-12-22" });
  const down = { ...eventbrite, crawl:async () => { throw new Error("405"); } };
  const index = await build({ sources:{ eventbrite:down }, directory:[], now:NOW, http:web({}), previous:{ events:[kept("AI Filmmakers Meetup", "11"), kept("The Spark Salon for New Adults", "12")] } });
  assert.deepEqual(index.events.map((e) => e.title), ["AI Filmmakers Meetup"]);
  assert.deepEqual(Object.keys(SOURCES).filter((name) => SOURCES[name].keepsEvent), ["eventbrite"], "a source's own helpers are not this filter");
});

test("an open list may link to a site that is not read", async () => {
  const listed = (source) => ({ ...normalize({ source, source_id:source, title:`Global AI Bootcamp ${source}`, url:`https://globalai.community/e/${source}`, start:"2027-03-06", city:"Valencia", trusted:true }), via:source, last_seen:"2026-12-23" });
  const down = { crawl:async () => { throw new Error("503"); } };
  const index = await build({ sources:{ "developers.events":down, telegram:down }, directory:[], now:NOW, http:web({}), previous:{ events:[listed("developers.events"), listed("telegram")] } });
  assert.deepEqual(index.events.map((e) => e.source), ["developers.events"]);
});
