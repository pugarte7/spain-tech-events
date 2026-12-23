// Courses stay in the index, apart from the meetups and conferences.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findEvents, listFilters } from "../api/_discovery.js";
import { tools } from "../api/mcp.js";
import { build, dedupe, normalize } from "../scripts/events.mjs";
import page from "../api/events.js";

const env = { now: new Date("2027-01-02T12:00:00Z") };
const sample = (source_id, fields = {}) => ({ source_id, source: "example", url: "https://example.org/" + source_id, title: "Quedada de Python",
  organizer: "Grupo", start: "2027-01-29T18:00:00+01:00", city: "Santiago de Compostela", fallback_type: "meetup", trusted: true, ...fields });
const course = (source_id, fields = {}) => sample(source_id, { source: "cntg", title: "Introducción a Python", organizer: "CNTG",
  start: "2027-01-11T09:00:00+01:00", fallback_type: "workshop", ...fields });
const index = (rows) => ({ events: rows.map((e) => normalize(e)), generated_at: env.now.toISOString() });
const titles = (out) => out.events.map((e) => e.title);

test("a training centre's programme and any course by name are training, a workshop is not", () => {
  const marked = (fields) => normalize(sample("x", fields)).training;
  assert.equal(marked({ source: "kzgunea", title: "Charla sobre IA", fallback_type: "talk" }), true);
  assert.equal(marked({ title: "ISTQB Foundation Training Course (in English, 3 days)", fallback_type: "event" }), true);
  assert.equal(marked({ title: "Power BI, nivel avanzado", training: true }), true);
  for (const title of ["Taller de robótica con Gemini", "Quedada de inicio de curso en Python", "Congreso de cursos de IA 2027"])
    assert.equal(marked({ title }), undefined, title);
});

test("courses go after the other events, are counted, and come first when asked for", () => {
  const all = index([course("a"), course("b", { title: "Kubernetes", start: "2027-01-12" }), sample("m")]);
  const found = findEvents(all, { city: "Santiago de Compostela" }, env);
  assert.deepEqual(titles(found), ["Quedada de Python", "Introducción a Python", "Kubernetes"]);
  assert.deepEqual([found.total, found.training.total, found.training.position], [3, 2, "last"]);
  assert.match(found.training.note, /training=true/);
  assert.deepEqual(titles(findEvents(all, { query: "python" }, env)), ["Quedada de Python", "Introducción a Python"]);
  assert.deepEqual(titles(findEvents(all, { query: "cursos de python" }, env)), ["Introducción a Python", "Kubernetes", "Quedada de Python"]);
  assert.equal(titles(findEvents(all, { query: "formación" }, env)).includes("Quedada de Python"), false);
  assert.deepEqual(titles(findEvents(all, { training: "true" }, env)), ["Introducción a Python", "Kubernetes"]);
  assert.deepEqual(titles(findEvents(all, { training: "false" }, env)), ["Quedada de Python"]);
  // Callers that already ask for workshops keep getting them, in date order.
  assert.deepEqual(titles(findEvents(all, { type: "workshop" }, env)), ["Introducción a Python", "Kubernetes"]);
  assert.equal(findEvents(all, { view: "summary", training: "true" }, env).events[0].training, true);
  assert.ok(tools().find((t) => t.name === "find_events").inputSchema.properties.training);
});

test("a result that matches more of the search still wins over one that matches less", () => {
  const all = index([course("a", { title: "Kubernetes", organizer: "CNTG" }), sample("m", { title: "Quedada de Rust" })]);
  assert.deepEqual(titles(findEvents(all, { query: "kubernetes santiago" }, env)), ["Kubernetes", "Quedada de Rust"]);
});

test("one course in many towns and editions is one result with the rest counted", () => {
  const all = index([course("1"), course("2", { city: "Lugo", start: "2027-01-12" }), course("3", { city: "Ourense", start: "2027-01-13" }),
    course("4", { title: "Introducción a Python - 2ª Edición", start: "2027-03-01" }), course("5", { organizer: "Otro centro" }), sample("m"), sample("n", { start: "2027-02-20" })]);
  const found = findEvents(all, {}, env);
  assert.deepEqual([found.total, found.total_occurrences, found.training.total], [4, 7, 2]);
  const [, , grouped] = found.events;
  assert.deepEqual([grouped.series.matching_dates, grouped.series.matching_places, grouped.series.following.map((e) => e.city)],
    [4, 3, ["Lugo", "Ourense", "Santiago de Compostela"]]);
  assert.equal(findEvents(all, { series: "all" }, env).total, 7);
  assert.equal(findEvents(all, { series: "next" }, env).total, 3);
  assert.equal(findEvents(all, { city: "Lugo" }, env).events[0].city, "Lugo");
});

test("the index and list_filters give events and training as two figures", async () => {
  const rows = [course("a"), course("b", { title: "Kubernetes" }), sample("m")];
  const built = await build({ sources: { example: { crawl: () => rows } }, http: {}, directory: [], now: env.now });
  assert.deepEqual([built.count, built.counts], [3, { events: 1, training: 2 }]);
  const counts = listFilters(built, env);
  assert.deepEqual([counts.total, counts.events, counts.training], [3, 1, 2]);
});

test("three listings of one event join: another hour, an edition number, a shared bootcamp", () => {
  const merge = (...rows) => dedupe(rows.map((e) => normalize(e)));
  const school = { title: "3rd Winter School on AI for 6G Communications", city: "Las Palmas" }, detail = "https://eventos.uc3m.es/156019/detail/school.html";
  assert.equal(merge(sample("s", { ...school, source: "symposium", url: detail, start: "2027-01-20T09:00:00Z" }),
    sample("i", { ...school, source: "ieee", register_url: detail, start: "2027-01-20T07:00:00Z", organizer: "IEEE" })).length, 1);
  const fair = { city: "Madrid", start: "2027-01-20T09:00:00+01:00" };
  assert.equal(merge(sample("e", { ...fair, source: "eventbrite", title: "EmpleaTECH 2027: ¡Tu futuro en tecnología empieza aquí!", organizer: "Tajamar" }),
    sample("s", { ...fair, source: "symposium", title: "10º EmpleaTECH 2027", organizer: "Madri+d" })).length, 1);
  const bootcamp = (city, start) => sample(city + start, { source: "globalai", title: `Global AI Bootcamp - ${city}`, city, start, organizer: "Global AI" });
  const shared = sample("e", { source: "eventbrite", title: "Global Power Platform Bootcamp & Global AI Bootcamp - Castellón 2027", city: "Castellón", start: "2027-02-20T09:00:00+01:00" });
  assert.equal(merge(shared, bootcamp("Castellón", "2027-02-20T10:00:00+01:00")).length, 1);
  assert.equal(merge(shared, bootcamp("Zaragoza", "2027-02-20T10:00:00+01:00")).length, 2);
});

test("a group's online session on Meetup and, translated, on Bevy is one event", () => {
  const pair = (one, two, organizer = "Google Developer Group Lleida", start = "2027-01-20T17:00:00+01:00") => dedupe([
    normalize(sample("m", { source: "meetup", title: one, organizer, online: true, city: null, start: "2027-01-20T17:00:00+01:00" })),
    normalize(sample("b", { source: "bevy", title: two, organizer: "GDG Lleida", online: true, city: null, start }))]).length;
  const [one, two] = ["Liquid Galaxy Agentic AI skill contest", "Concurso de habilidades de IA agéntica de Liquid Galaxy"];
  assert.equal(pair(one, two), 1);
  assert.equal(pair(one, two, "Google Developer Group Lleida", "2027-01-20T19:00:00+01:00"), 2);
  assert.equal(pair(one, two, "Flutter Lleida"), 2);
  const session = (n) => [`Ask us anything about Liquid Galaxy and GSoC, session ${n}`, `Pregúntanos sobre Liquid Galaxy y GSoC, sesión ${n}`];
  assert.equal(pair(session(3)[0], session(3)[1], "Flutter Lleida"), 1);
  assert.equal(pair(session(2)[0], session(3)[1], "Flutter Lleida"), 2);
});

test("a spreadsheet certificate is not a tech event", () => {
  assert.equal(normalize(sample("x", { title: "Título oficial GRATUITO: aplicaciones informáticas, hojas de cálculo Excel", trusted: false })), null);
});

test("the text page lists courses last, says how many and links them", async (t) => {
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const rows = [course("1", { start: day(1) }), course("2", { start: day(2), city: "Lugo" }), sample("m", { start: day(5) })];
  t.mock.method(globalThis, "fetch", async () => Response.json({ version: 3, generated_at: new Date().toISOString(), communities: [], sources: {}, events: rows.map((e) => normalize(e)) }));
  const open = async (query) => (await page.fetch(new Request("https://spaintechevents.com/api/events" + query))).text();
  const html = await open("?lugar=galicia");
  assert.match(html, /1 evento, del más cercano al más lejano\. Detrás va 1 curso\./);
  assert.ok(html.indexOf("Quedada de Python") < html.indexOf("Introducción a Python"));
  assert.match(html, /Hay 1 fecha más, en 2 localidades en total/);
  assert.match(html, /Solo los cursos: <a href="[^"]*lugar=galicia&#38;tipo=curso"/);
  assert.match(await open("?q=cursos+python"), /Delante va 1 curso\./);
  const only = await open("?lugar=galicia&tipo=cursos");
  assert.match(only, /1 curso, del más cercano/);
  assert.doesNotMatch(only, /Quedada de Python/);
});
