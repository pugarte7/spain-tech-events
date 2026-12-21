import assert from "node:assert/strict";
import { test } from "node:test";
import { atana, coit, olympiad } from "../lib/sources/regional.mjs";
import { publicSchedule } from "../lib/sources/eventbrite.mjs";
import { dedupe, normalize } from "../scripts/events.mjs";
import { findEvents, listFilters } from "../api/_discovery.js";

const today = "2026-12-21", env = { now: new Date(today) };

test("a competition in two venues counts once nationally and is searchable in each city", () => {
  const page = "<!-- Olimpiada Informática de Extremadura que se celebrará en Cáceres el 4 de enero de 2027. --> " +
    "Olimpiada Informática de Extremadura que se celebrará simultáneamente en Mérida y en Cáceres el día 5 de febrero de 2027.";
  const events = olympiad(page, today).map(normalize);
  const index = { events, generated_at:today };
  const totals = listFilters(index, env);
  assert.equal(totals.total, 1);
  assert.equal(totals.regions.EX.events, 1);
  assert.deepEqual(totals.cities, { "Cáceres":1, "Mérida":1 });
  for (const city of ["Merida","Cáceres"]) assert.equal(findEvents(index, { city }, env).events[0].date, "2027-02-05");
  assert.equal(olympiad(page, "2027-03-01").length, 0);
});

test("COIT requires agreement between the announced date and the congress countdown", () => {
  const page = 'Congreso COIT Murcia 2027 10 y 11 de marzo (Murcia) <div data-date="2027-03-10T08:00:00Z"></div>';
  assert.equal(coit(page.replace("03-10","04-10"), today).length, 0);
  const e = normalize(coit(page,today)[0]);
  assert.deepEqual([e.start,e.end,e.city,e.region], ["2027-03-10","2027-03-11","Murcia","MU"]);
});

test("ATANA uses the actual date of a ceremony, and discards cancelled and foreign meetings", () => {
  const e = { title:"Premio CIO Navarra 2026", start_date:"2027-01-27 12:00:00", status:"publish",
    url:"https://www.atana.org/evento/test/", description:"Inscripciones en Pamplona", timezone:"Europe/Madrid" };
  const results = atana({events:[e,{...e,venue:{country:"FR"}},{...e,status:"draft"},{...e,title:"Cancelado"}]});
  assert.equal(results.length, 1);
  const ceremony = normalize(results[0]);
  assert.deepEqual([ceremony.date,ceremony.city,ceremony.region], ["2027-01-27","Pamplona","NC"]);
});

test("regional editions in different regions do not merge on a shared title or signup link", () => {
  const raw = { title:"Global Power Platform Bootcamp", url:"https://example.org/", start:"2027-02-19", trusted:true };
  const events = ["Mallorca","Barcelona"].map((city,i) => normalize({...raw, city, source:String(i)}));
  assert.equal(dedupe(events).length, 2);
});

test("a single Eventbrite session cannot block a calendar until the same day next year", () => {
  const raw = { start:"2027-05-05T19:00:00+02:00", end:"2028-05-05T21:00:00+02:00" };
  assert.equal(publicSchedule(raw).end, null);
  const weekend = {...raw, end:"2027-05-07T21:00:00+02:00"};
  assert.deepEqual(publicSchedule(weekend), weekend);
});
