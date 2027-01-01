import test from "node:test";
import assert from "node:assert/strict";
import { findEvents } from "../api/mcp.js";
import { dedupe, normalize } from "../scripts/events.mjs";

let n = 0;
const event = (over) => normalize({ source: "confwatch", source_id: String(++n), url: `https://example.org/${n}`, title: "Datos", start: "2027-04-10",
  city: "Madrid", type: "conference", trusted: true, ...over });
const titles = (...events) => dedupe(events.map(event)).map((e) => e.title);

test("a conference whose calendars count the day before it is one event", () => {
  assert.deepEqual(titles(
    { source: "techconf", title: "Píntega Conf 2027", start: "2027-04-09", end: "2027-04-10", city: "A Coruña" },
    { title: "Píntega Conf 2027 — Píntega Conf '27", start: "2027-04-10", end: "2027-04-10", city: "A Coruña" }), ["Píntega Conf 2027"]);
  assert.deepEqual(titles(
    { source: "sarao", title: "La Quinta Datolada 2027", start: "2027-04-24T09:00:00+02:00", city: "A Coruña" },
    { title: "La Datolada 2027", start: "2027-04-23", end: "2027-04-24", city: "A Coruña" }), ["La Quinta Datolada 2027"]);
  assert.deepEqual(titles(
    { source: "techconf", title: "RootedCon 2027", start: "2027-03-04", end: "2027-03-06" },
    { source: "telegram", title: "RootedCON: Madrid, ya tenemos fechas!", start: "2027-03-01", end: "2027-03-06" }), ["RootedCon 2027"]);
});

test("a group's session at a fair is not the fair", () => {
  assert.equal(titles(
    { source: "luma", title: "Women in Blockchain Talks × Talent Arena 2027 | Barcelona", start: "2027-03-01", end: "2027-03-03", city: "Barcelona" },
    { source: "techconf", title: "Talent Arena 2027", start: "2027-03-01", end: "2027-03-03", city: "Barcelona" },
    { source: "hackbarna", title: "Talent Arena", start: "2027-03-01T09:00:00+01:00", end: "2027-03-03", city: "Barcelona" }).length, 2);
});

test("a group's evening is one event under the name of its series and of its talk", () => {
  const at = { start: "2027-01-27T18:30:00+01:00", city: "Barcelona", type: "meetup" }, host = { organizer: "womanTech Barcelona", venue: "Doctoralia" };
  const talk = { ...at, ...host, source: "meetup", title: "WomanTech: Introduction to Claude Code" }, series = { ...at, ...host, source: "eventos.wiki", title: "Women in Tech: Meetup (enero)" };
  assert.deepEqual(titles(talk, series, { ...at, source: "hackbarna", title: "Women in Tech: Meetup", organizer: "woman-in-tech", venue: "La Fuga" }), [talk.title]);
  assert.equal(titles(talk, { ...series, venue: "La Fuga" }).length, 2, "the same hour in another room");
  assert.equal(titles(talk, { ...series, source: "meetup" }).length, 2, "one calendar with two sessions");
});

test("the day before a conference stays when it is an event of its own", () => {
  assert.equal(titles(
    { source: "sarao", title: "BilboStack 2027", start: "2027-01-30T09:00:00+01:00", city: "Bilbao" },
    { title: "Bilbostack 2027 — La Previa (free community event)", start: "2027-01-29", end: "2027-01-29", city: "Bilbao" }).length, 2);
  assert.equal(titles(
    { source: "sarao", title: "Encuentro Bitcoin Madrid", start: "2027-04-09T19:00:00+02:00", end: "2027-04-09T21:00:00+02:00", type: "meetup" },
    { source: "meetup", title: "Encuentro Bitcoin Madrid", start: "2027-04-10T19:00:00+02:00", end: "2027-04-10T21:00:00+02:00", type: "meetup" }).length, 2,
  "two evenings with their own hours are two events");
});

test("a listing that names the next town is the same event, and another venue is not", () => {
  const bootcamp = { source: "eventbrite", title: "Global Power Platform & Agent Bootcamp 2027 | Alicante", start: "2027-02-20T08:30:00+01:00", city: "San Vicente del Raspeig" };
  assert.equal(titles(bootcamp, { source: "developers.events", title: "Global Power Platform Bootcamp Alicante 2027", start: "2027-02-20", city: "Alicante" }).length, 1);
  assert.equal(titles(bootcamp, { source: "developers.events", title: "Global Power Platform Bootcamp Valencia 2027", start: "2027-02-20", city: "Valencia" }).length, 2);
  const lego = (title, city) => ({ source: "firstlegoleague", title, city, start: "2027-02-27", type: "competition" });
  assert.equal(titles(lego("FIRST LEGO League · Barcelona I", "Barcelona"), lego("FIRST LEGO League · Barcelona II", "Barcelona")).length, 2);
});

test("a title in Catalan or behind another programme's name is the same event", () => {
  assert.equal(titles({ title: "Jornadas de SIG Libre 2027", start: "2027-06-09", end: "2027-06-10", city: "Girona" },
    { source: "symposium", title: "Jornades SIG lliure 2027", start: "2027-06-09T09:00:00+02:00", end: "2027-06-10T19:00:00+02:00", city: "Girona" }).length, 1);
  assert.equal(titles({ source: "techconf", title: "CodeRioja 2027", start: "2027-02-27", city: "Logroño" },
    { source: "bevy", title: "DevFest- 2026 [CodeRioja]", start: "2027-02-27T09:30:00+01:00", city: "Logroño" }).length, 1);
  assert.equal(titles({ title: "Blockchain 2027", start: "2027-02-27" },
    { source: "luma", title: "Afterwork de blockchain y pagos", start: "2027-02-27T19:00:00+01:00" }).length, 2, "a subject is not a name");
});

test("a room or a hall sold on its own page is part of its event", () => {
  const fair = { source: "eventbrite", title: "EmpleaTECH 2027: ¡Tu futuro en tecnología empieza aquí!", start: "2027-01-20T09:00:00+01:00", end: "2027-01-20T14:00:00+01:00", venue: "La Nave" };
  const room = { source: "eventbrite", title: "Sala Talent in Tech - Empleatech", start: "2027-01-20T10:00:00+01:00", end: "2027-01-20T11:00:00+01:00", venue: "La Nave" };
  assert.deepEqual(titles(fair, room), [fair.title]);
  assert.equal(titles(fair, { ...room, title: "Afterwork de Empleatech", start: "2027-01-20T19:00:00+01:00", end: "2027-01-20T21:00:00+01:00" }).length, 2);
  assert.deepEqual(titles({ title: "E-Show Madrid 2027", url: "https://www.techshowmadrid.es/e-show", start: "2027-10-27", end: "2027-10-28" },
    { title: "Madrid Tech Show 2027", url: "https://www.madridtechshow.es/", start: "2027-10-27", end: "2027-10-28" }), ["Madrid Tech Show 2027"]);
  assert.equal(titles({ title: "Smart City Expo World Congress 2027", start: "2027-11-02", end: "2027-11-04", city: "Barcelona" },
    { source: "venues", title: "Barcelona Cybersecurity Congress", start: "2027-11-02", end: "2027-11-04", city: "Barcelona" }).length, 2, "two congresses can share a venue");
});

test("one evening sold under three names is one event", () => {
  const night = (what) => ({ source: "eventbrite", title: `${what} and Business Networking | Elevating Your Potential - Madrid`, start: "2027-01-13T18:00:00+01:00",
    end: "2027-01-13T20:00:00+01:00", venue: "Areia Club", description: `Strive welcomes you to '${what} and Business Networking', an event for tenured and newcomers at Areia Club! Event is 18+.` });
  assert.equal(titles(night("Tech"), night("Engineering"), night("Blockchain")).length, 1);
  assert.equal(titles(night("Tech"), { ...night("Engineering"), start: "2027-02-10T18:00:00+01:00", end: "2027-02-10T20:00:00+01:00" }).length, 2);
  const course = (what, text) => ({ ...night(what), title: `${what} | Cibernàrium`, description: text });
  assert.equal(titles(course("Iniciación a Python", "Aprende a programar desde cero con ejercicios guiados y un proyecto propio en Python."),
    course("Iniciación a Excel", "Domina las tablas dinámicas y las fórmulas más usadas en la oficina con casos reales.")).length, 2, "two courses at one time in one centre");
});

test("a home page in another language is the same page, and one of its inner pages is not", () => {
  const summit = (over) => normalize({ source: "techconf", title: "Gen AI Summit 2027", url: "https://genaisummit.eu/", start: "2027-04-13", city: "Valencia", trusted: true, ...over });
  const other = (url) => summit({ source: "eventos.wiki", title: "GenAI Summit EU 2027", url: "https://eventos.wiki/genai", register_url: url, start: "2027-04-13T09:00:00+02:00" });
  const [event, ...rest] = dedupe([summit(), other("https://genaisummit.eu/en/")]);
  assert.equal(rest.length, 0);
  assert.deepEqual([event.start, event.also], ["2027-04-13T09:00:00+02:00", ["https://eventos.wiki/genai"]]);
  assert.equal(dedupe([summit({ title: "Python night" }), other("https://genaisummit.eu/en/workshops")]).length, 2);
});

test("a series is one whether or not a listing adds the street to the venue", () => {
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const night = (id, n, venue) => ({ ...normalize({ source: "meetup", source_id: id, title: "Python night", url: `https://x.test/${id}`, start: day(n), city: "Madrid", organizer: "Python Madrid", venue }), via: "meetup" });
  const index = { generated_at: new Date().toISOString(), sources: {}, communities: [], events: [night("a", 5, "Hotel Wipton, C. de Jorge Juan 17"), night("b", 12, "Hotel Wipton"), night("c", 19, "La Nave")] };
  assert.deepEqual(findEvents(index, { query: "python night", series: "next" }).events.map((e) => e.series?.matching_dates ?? 1), [2, 1]);
});

test("one conference under its brand with and without the region, its front page or this edition's", () => {
  assert.equal(titles(
    { source: "techconf", title: "Gen AI Summit 2027", start: "2027-04-13", end: "2027-04-14", city: "Valencia" },
    { source: "eventos.wiki", title: "GenAI Summit EU 2027", start: "2027-04-13T09:00:00+02:00", end: "2027-04-14", city: "Valencia" }).length, 1);
  const twins = { source: "congresses", title: "Digital Twins and Applications Europe 2027", url: "https://twins.example.org/dta-europe-2027", start: "2027-06-08", end: "2027-06-09" };
  const listed = { source: "research", title: "DTA 2027 · IET International Conference on Digital Twins and Applications", url: "https://twins.example.org/", start: "2027-06-08", end: "2027-06-09" };
  assert.equal(titles(twins, listed).length, 1);
  assert.equal(titles(twins, { ...listed, end: "2027-06-08" }).length, 2, "a day of its own is not the whole conference");
  assert.equal(titles(twins, { ...listed, title: "Quantum Sensing 2027" }).length, 2);
  assert.equal(titles(
    { source: "confwatch", title: "KubeCon + CloudNativeCon Europe 2027", url: "https://events.example.org/kubecon-europe/", start: "2027-03-15", end: "2027-03-18" },
    { source: "developers.events", title: "OpenShellCon Europe", url: "https://events.example.org/kubecon-europe/co-located-events/openshellcon/", start: "2027-03-15", end: "2027-03-15" }).length, 2);
});

test("two user groups that share a day and a ticket are one event", () => {
  const camp = { source: "developers.events", start: "2027-02-20", city: "Castellón" };
  assert.equal(titles({ ...camp, title: "Global AI Bootcamp 2027", url: "https://www.globalaicastellon.es/" },
    { ...camp, title: "Global Power Platform Bootcamp Castelló de la Plana 2027", url: "https://www.powerplatformcastellon.es/" }).length, 1);
});

test("an evening that two Meetup groups post is one event, at the hour of their pages and not of the calendar", () => {
  const at = { city: "Madrid", type: "meetup", end: "2027-01-22T20:00:00+01:00", address: "C. de Manuel Tovar, 33" };
  const sarao = { ...at, source: "sarao", organizer: "OWASP Madrid", title: "Seguridad en la era de la IA - Sesión 2 (OWASP Madrid)", start: "2027-01-22T16:00:00+01:00" };
  const group = { ...at, source: "meetup", organizer: "OWASP Madrid", title: "Seguridad en la era de la IA - Modo práctico (OWASP Madrid)", start: "2027-01-22T17:00:00+01:00" };
  const partner = { ...group, organizer: "AI Security Engineers - Madrid, ES", address: "Calle de Manuel Tovar 33, 3.ª planta." };
  const read = (...events) => dedupe(dedupe(events.map(event)));
  for (const order of [[sarao, group, partner], [sarao, partner, group]]) {
    const [one, ...more] = read(...order);
    assert.deepEqual(more, []);
    assert.equal(one.start, group.start);
    assert.equal(one.also_ids.length, 2, "both saved links");
  }
  assert.equal(read({ ...sarao, source: "luma" }, group)[0].start, sarao.start, "the organiser's own page keeps its hour");
  assert.equal(read(sarao, group, { ...partner, title: "Taller de forense en Android" }).length, 2, "another talk at the same door");
  assert.equal(read(sarao, group, { ...partner, start: "2027-01-22T19:00:00+01:00" }).length, 2, "a later session");
});
