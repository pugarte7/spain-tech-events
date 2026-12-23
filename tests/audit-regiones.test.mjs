import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as agendas from "../lib/sources/agendas.mjs";
import * as cntg from "../lib/sources/cntg.mjs";
import * as skills from "../lib/sources/skills.mjs";
import { withoutLongCourses } from "../lib/coverage.mjs";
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
  assert.deepEqual(detail("<h1>Comfy</h1>"), {});
  assert.deepEqual((await listed("ticsalutsocial.cat")).map(brief), [["2027-01-21", "2027-01-21", "Barcelona"], ["2027-06-08", "2027-06-08", "Barcelona"]]);
});

test("Navarre, Aragon, Castilla-La Mancha, Valencia and Salamanca", async () => {
  assert.deepEqual((await listed("www.cein.es")).map(brief), [["2027-01-12", "2027-01-26", "Pamplona"], ["2027-01-21T10:00", "2027-01-21T17:00", "Pamplona"]]);
  assert.deepEqual((await listed("www.fundacionibercaja.es")).map(e => [...brief(e), e.region_hint]), [["2027-02-03", "2027-02-24", "Guadalajara", "CM"]]);
  assert.deepEqual((await listed("idia.es")).map(brief), [["2027-01-14T12:30", null, "Zaragoza"]]);
  assert.deepEqual((await listed("www.camaravalencia.com")).map(brief), [["2027-01-14", "2027-02-10", "en línea"]]);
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

test("Cibernàrium: one record per edition with sessions, none for self-paced courses or Canva", () => {
  const found = skills.cibernariumPage(JSON.parse(sample("cibernarium.json")), today);
  assert.deepEqual(found.map(e => [e.start, e.end, e.online, e.city ?? null, e.registration]), [
    ["2026-12-28T09:30:00", "2026-12-30T12:30:00", false, "Barcelona", "full"], ["2027-01-15T09:30:00", "2027-01-29T13:30:00", false, "Barcelona", "open"],
    ["2027-01-04T09:30:00", "2027-01-07T12:30:00", true, null, "full"], ["2027-01-18T10:00:00", "2027-01-22T13:00:00", true, null, "not_open_yet"]]);
  assert.equal(dedupe(found.map(e => normalize(e))).length, 4);
  assert.ok(normalize(found[2]).topics.includes("ai"));
  assert.throws(() => skills.cibernariumPage({}, today), /Missing Cibernàrium calendar/);
});

test("SPRI: OneDrive stays out and an in-person session takes its place from its page", () => {
  const { events, more } = skills.spriPage(sample("spri.html"));
  assert.deepEqual(events.map(e => [e.title, e.start, e.online]), [["AGENTES DE IA: delega tareas y revisa resultados", "2026-12-28T09:30", true]]);
  assert.equal(more, true);
  assert.deepEqual(skills.spriPlace(sample("spri-event.html")), { venue:"Parque Tecnológico de Euskadi - Campus Miñano", city:"Vitoria-Gasteiz", postcode:"01510" });
  assert.throws(() => skills.spriPage("<html>"), /Missing SPRI calendar/);
});

test("KZgunea: a page per centre, live video as online, distance courses out", () => {
  const html = sample("kzgunea.html");
  assert.deepEqual(skills.kzguneaCourses(html), ["253", "230", "137", "298"]);
  const { events, more } = skills.kzguneaPage(html, today);
  assert.deepEqual(events.map(brief), [["2027-01-07T09:00", "2027-01-12T11:00", "Gernika-Lumo"],
    ["2027-01-11T16:00", "2027-01-13T18:00", "San Sebastián"], ["2027-01-11T18:00", "2027-01-12T20:00", "en línea"]]);
  assert.equal(new Set(events.map(e => e.url)).size, 3);
  assert.ok(events.every(e => normalize(e).region === "PV"));
  assert.equal(more, true);
  assert.throws(() => skills.kzguneaPage("<html>", today), /Missing KZgunea timetable/);
});

test("PalmaActiva: web design with AI yes, email and Instagram no", () => {
  const found = skills.palmaPage(sample("palma.html"), today);
  assert.deepEqual(found.map(e => [e.title, e.start, e.end, e.city, e.capacity]), [["Dissenya la teva web amb IA", "2027-01-25", "2027-02-05", "Palma", 15]]);
  assert.throws(() => skills.palmaPage("<html>", today), /Missing PalmaActiva calendar/);
});

test("CNTG: courses still to start and talks, with the subject of their group", () => {
  const found = cntg.programme(sample("cntg.html"), today);
  assert.deepEqual(found.map(e => [e.title, e.start, e.end, e.online, e.city, e.keywords]), [
    ["Architecting on AWS", "2027-02-01", "2027-02-12", true, null, "AWS"],
    ["Administración de redes Cisco CCNA v7", "2027-01-11", "2027-03-22", false, "Santiago de Compostela", "Cisco"],
    ["Pentesting autónomo y seguridad continua con AWS security agent", "2027-01-11T16:30", null, false, "Santiago de Compostela", "AWS"],
    ["Estrategia y Gobernanza en Ciberseguridad", "2027-01-14T16:30", null, true, null, "Ciberseguridad"]]);
  // Bookkeeping stays out also while it is still to come.
  assert.ok(!cntg.programme(sample("cntg.html"), "2026-11-01").some(e => /Contabilidad/.test(e.title)));
  assert.deepEqual(found.map(e => normalize(e)).map(e => [e.region, e.type]), [["GA", "workshop"], ["GA", "workshop"], ["GA", "workshop"], ["GA", "workshop"]], "a training centre gives classes");
  assert.throws(() => cntg.programme("<html>", today), /Missing CNTG calendar/);
});

test("CNTG: a course near its start says whether it still takes applications", async () => {
  const page = sample("cntg-course.html");
  assert.equal(cntg.applications(page, today), "closed");
  assert.equal(cntg.applications(page, "2026-12-01"), "open");
  assert.equal(cntg.applications(page, "2026-11-01"), "not_open_yet");
  const asked = [], site = http(url => { asked.push(url); return url.endsWith("/programacion-actual") ? sample("cntg.html") : page; });
  const found = await cntg.crawl(site, now);
  assert.equal(asked.length, 3);
  assert.deepEqual(found.map(e => e.registration ?? null), ["closed", "closed", null, null]);
  const { records, warning } = await cntg.crawl(http(url => { if (!url.endsWith("/programacion-actual")) throw new Error("HTTP 500"); return sample("cntg.html"); }), now);
  assert.equal(records.length, 4);
  assert.match(warning, /2 detail pages failed/);
});

test("a course of more than a month is a course, not an event", () => {
  const course = (start, end, fallback_type = "workshop") => ({ start, end, fallback_type });
  const list = [course("2027-01-11", "2027-02-11"), course("2027-01-11", "2027-03-22"), course("2027-01-11", null), course("2027-01-30", "2027-03-19", "talk")];
  assert.deepEqual(withoutLongCourses(list), [list[0], list[2], list[3]]);
  assert.deepEqual(withoutLongCourses({ records:list, warning:"x" }), { records:[list[0], list[2], list[3]], warning:"x" });
});

test("Catalan and Basque titles about AI and programming read as tech", () => {
  assert.ok(topicsOf("Intel·ligència artificial per a tothom").includes("ai"));
  assert.ok(topicsOf("Adimen artifizialaren tailerra").includes("ai"));
  assert.ok(isTech("Introducció a la programació"));
  assert.ok(!isTech("Programa de música"));
});
