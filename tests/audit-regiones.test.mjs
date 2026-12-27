import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as agendas from "../lib/sources/agendas.mjs";
import { topicsOf, isTech } from "../lib/classify.mjs";
import { dedupe, normalize } from "../scripts/events.mjs";

const today = "2026-12-23", now = new Date("2026-12-23T09:00:00Z");
const sample = name => readFileSync(new URL(`fixtures/audit-regiones/${name}`, import.meta.url), "utf8");
const cards = JSON.parse(sample("cards.json")), tribe = JSON.parse(sample("tribe.json"));
const site = host => agendas.SITES.find(s => s.host === host);
const brief = e => [e.start, e.end ?? null, e.online ? "en línea" : e.city ?? null];
/** Reads one site from its sample: the listing first, then the pages it links to. */
const http = answer => ({ text:async url => answer(url), json:async url => JSON.parse(answer(url)) });
const listed = async host => {
  const { html, details = {} } = cards[host];
  const result = await agendas.crawl(http(url => details[url] ?? html), now, null, [{ ...site(host), pages:1 }]);
  assert.ok(Array.isArray(result), result.warning);
  return result;
};

test("dates are read as people write them, and never without a year", () => {
  assert.deepEqual(agendas.dates("14.01.27"), ["2027-01-14", "2027-01-14"]);
  assert.deepEqual(agendas.dates("28 – 29 Enero, 2027"), ["2027-01-28", "2027-01-29"]);
  assert.deepEqual(agendas.dates("21 gener 2027"), ["2027-01-21", "2027-01-21"]);
  assert.deepEqual(agendas.dates("Del 23 de diciembre al 05 de enero de 2027"), ["2026-12-23", "2027-01-05"]);
  assert.deepEqual(agendas.dates("Del 3 al 24 de febrero de 2027"), ["2027-02-03", "2027-02-24"]);
  assert.equal(agendas.dates("jueves 14 de enero"), null);
  assert.equal(agendas.dates("31/02/2027"), null);
  assert.deepEqual(agendas.schedule("21/01/2027 10:00 - 14:00 y 15:00 - 17:00"), { start:"2027-01-21T10:00", end:"2027-01-21T17:00" });
});

test("general calendars give up their technology and nothing else", () => {
  for (const title of ["Tres automatizaciones básicas con IA para vender más", "Cómo evitar el robo de cuentas y contraseñas en tu negocio", "Deep Tech Capital"]) assert.ok(agendas.relevant(title), title);
  for (const title of ["Diseña tu plan Básico", "Misión comercial a Polonia", "Go on! Inglés para tus mañanas. Nivel B1", "Extraescolar Escuela de Pilotos. Aprende a volar un dron",
    "SEO social: cómo convertir TikTok en ventas", "Presenta tu candidatura: premios a la innovación tecnológica"]) assert.ok(!agendas.relevant(title), title);
});

test("The Events Calendar: rooms, webinars, other countries and dates that are placeholders", () => {
  const read = host => agendas.tribeEvents(tribe[host], site(host), today);
  assert.deepEqual(read("camaravalladolid.com").map(brief), [["2027-01-12T08:30", "2027-01-12T10:30", "en línea"]]);
  assert.deepEqual(read("sevillatechpark.es").map(e => [e.title, e.city, e.venue]), [["New Space & Solutions", "Sevilla", "Auditorio Cartuja"]]);
  assert.deepEqual(read("intechtenerife.es"), []);
  assert.deepEqual(read("functionalprint.com"), []);
  // "Tu tienda online" is the subject. With no place given, no town is guessed.
  assert.deepEqual(read("camaraleon.com").map(e => [e.online, e.city, e.region_hint]), [[false, null, "CL"], [false, null, "CL"]]);
  assert.throws(() => agendas.tribeEvents({ code:"rest_no_route" }, site("camaraleon.com"), today), /no events API/);
});

test("SECPHO takes hours and place from each event's page", async () => {
  assert.deepEqual((await listed("www.secpho.org")).map(e => [...brief(e), e.registration]).sort(), [
    ["2027-01-26T09:15", null, "Bilbao", null], ["2027-02-11T12:00", "2027-02-11T13:30", "en línea", "members_only"]]);
  assert.equal(agendas.secphoFacts("<h2>Ubicación</h2><p>Por confirmar</p>", { start:"2027-01-27" }), null);
});

test("Catalan calendars: ACCIÓ, Clúster Digital, Canòdrom and TIC Salut", async () => {
  assert.deepEqual((await listed("agenda.accio.gencat.cat")).map(brief), [["2027-01-13", "2027-01-13", "Barcelona"], ["2027-01-28", "2027-01-28", "Cornellà de Llobregat"]]);
  const cluster = await listed("clusterdigital.cat");
  assert.deepEqual(cluster.map(e => [e.start, e.online, e.city ?? null, e.registration]), [
    ["2027-01-21", false, "Bellaterra", "members_only"], ["2027-01-22", true, null, null], ["2027-02-11", false, null, null]]);
  assert.ok(normalize(cluster[1]).topics.includes("ai"));
  // A guided tour of the building and a workshop for children stay out.
  assert.deepEqual((await listed("canodrom.barcelona")).map(brief), [["2027-01-30T10:00:00+01:00", "2027-01-30T14:00:00+01:00", "Barcelona"]]);
  const { detail } = site("canodrom.barcelona");
  assert.deepEqual(detail('<form id="session_new_user">'), { url:"https://canodrom.barcelona/es/agenda" }, "a page for members only");
  const meeting = '<script type="application/ld+json">{"@type":"Event","startDate":"2027-03-23T18:00:00+01:00","endDate":"2027-03-23T19:30:00+01:00"}</script>';
  assert.deepEqual(detail(meeting, { start:"2027-02-09T18:00:00+01:00" }), { url:"https://canodrom.barcelona/es/agenda" }, "the same workshop on another day");
  assert.deepEqual(detail(meeting, { start:"2027-03-23T18:00:00+01:00" }), {});
  assert.deepEqual(detail("<h1>Comfy</h1>"), {});
  assert.deepEqual((await listed("ticsalutsocial.cat")).map(brief), [["2027-01-21", "2027-01-21", "Barcelona"], ["2027-06-08", "2027-06-08", "Barcelona"]]);
});

test("Navarre, Aragon, Castilla-La Mancha, Valencia and Salamanca", async () => {
  // Its first card is a course for startups that signed up in December.
  assert.deepEqual((await listed("www.cein.es")).map(brief), [["2027-01-21T10:00", "2027-01-21T17:00", "Pamplona"]]);
  assert.deepEqual((await listed("idia.es")).map(brief), [["2027-01-14T12:30", null, "Zaragoza"]]);
  assert.deepEqual((await listed("valenciainnovationcapital.com")).map(e => [...brief(e), e.venue]), [["2027-01-12T10:00", "2027-01-12T12:30", "Valencia", "La Harinera"]]);
  assert.deepEqual((await listed("air-institute.com")).map(brief), [["2027-01-29", "2027-01-29", "Salamanca"]]);
});

test("schema.org listings: a fair in Munich stays out and a webinar has no address", async () => {
  const [robots, ...rest] = await listed("www.tecnalia.com");
  assert.equal(rest.length, 0);
  assert.deepEqual([...brief(robots), robots.url], ["2027-01-26", "2027-01-26", "San Sebastián", "https://www.tecnalia.com/agenda/robotekin-topaketak-robotica-retos-industria"]);
  const [webinar] = await listed("www.camarabilbao.com");
  assert.deepEqual([webinar.online, webinar.city, webinar.venue], [true, null, null]);
  assert.equal(normalize(webinar).region, "PV");
});

test("one calendar down is a warning, all of them down an error", async () => {
  const two = [site("camaravalladolid.com"), site("sevillatechpark.es")];
  const down = host => http(url => { if (url.includes(host)) throw new Error("HTTP 503"); return JSON.stringify(tribe["camaravalladolid.com"]); });
  const partial = await agendas.crawl(down("sevillatechpark"), now, null, two);
  assert.equal(partial.records.length, 1);
  assert.match(partial.warning, /1 of 2 not read: sevillatechpark\.es \(HTTP 503\)/);
  await assert.rejects(agendas.crawl(down("https"), now, null, two), /agendas: /);
  await assert.rejects(agendas.crawl(http(() => "<html>Mantenimiento</html>"), now, null, [site("clusterdigital.cat")]), /no calendar in the page/);
});

test("Catalan and Basque titles about AI and programming read as tech", () => {
  assert.ok(topicsOf("Intel·ligència artificial per a tothom").includes("ai"));
  assert.ok(topicsOf("Adimen artifizialaren tailerra").includes("ai"));
  assert.ok(isTech("Introducció a la programació"));
  assert.ok(!isTech("Programa de música"));
});
