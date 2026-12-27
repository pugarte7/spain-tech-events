// Courses stay out of the index. Several listings of one event are one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findEvents } from "../api/_discovery.js";
import { build, dedupe, normalize } from "../scripts/events.mjs";

const env = { now: new Date("2027-01-02T12:00:00Z") };
const sample = (source_id, fields = {}) => ({ source_id, source: "example", url: "https://example.org/" + source_id, title: "Quedada de Python",
  organizer: "Grupo", start: "2027-01-29T18:00:00+01:00", city: "Santiago de Compostela", fallback_type: "meetup", trusted: true, ...fields });
const index = (rows) => ({ events: rows.map((e) => normalize(e)), generated_at: env.now.toISOString() });
const titles = (out) => out.events.map((e) => e.title);

test("a course is not an event, by its title or by what its text says", async () => {
  const kept = (fields) => Boolean(normalize(sample("x", fields)));
  for (const fields of [
    { title: "Curso de Python", fallback_type: "workshop" },
    { title: "ISTQB Foundation Training Course (in English, 3 days)", fallback_type: "event" },
    { title: "Vibe Coding Bootcamp", fallback_type: "conference" },
    { title: "Abrimos el registro para las formaciones de #RootedCON2027!", fallback_type: "workshop" },
    { title: "Principios básicos en R", fallback_type: "talk", start: "2027-03-01", end: "2027-03-10", description: "El objetivo de este curso es dar los recursos básicos de R." },
  ]) assert.equal(kept(fields), false, fields.title);
  for (const title of ["Taller de robótica con Gemini", "Quedada de inicio de curso en Python", "Congreso de cursos de IA 2027", "Global AI Bootcamp Valencia"])
    assert.equal(kept({ title }), true, title);
  assert.equal(kept({ title: "Jornadas de Python", fallback_type: "talk", description: "Este curso volvemos a la facultad." }), true, "a single day");
  // One that an earlier index had goes too, and the report counts what was left out.
  const [old] = [sample("m")].map((e) => ({ ...normalize(e), id: "0123456789", title: "Curso de Rust", type: "workshop", url: "https://example.org/old", via: "example", last_seen: "2027-01-01" }));
  const built = await build({ sources: { example: { crawl: () => [sample("m"), sample("c", { title: "Curso de Python", fallback_type: "workshop" })] } },
    http: {}, directory: [], now: env.now, previous: { version: 3, rules: 4, events: [old], communities: [], sources: {} } });
  assert.deepEqual(built.events.map((e) => e.title), ["Quedada de Python"]);
  assert.equal(built.sources.example.courses, 1);
});

test("a result that matches more of the search still wins over one that matches less", () => {
  const all = index([sample("a", { title: "Kubernetes" }), sample("m", { title: "Quedada de Rust" })]);
  assert.deepEqual(titles(findEvents(all, { query: "kubernetes santiago" }, env)), ["Kubernetes", "Quedada de Rust"]);
});

test("a fair that a list describes after its name is the same fair in the next town", () => {
  const fair = { start: "2027-03-31", end: "2027-04-02", fallback_type: "conference" };
  assert.equal(dedupe([sample("s", { ...fair, source: "startupjobs", title: "Advanced Factories 2027", city: "L'Hospitalet de Llobregat", organizer: "Nebext" }),
    sample("a", { ...fair, source: "afe", title: "ADVANCED FACTORIES - Feria Industrial y Congreso", city: "Barcelona", organizer: "AFE" })].map((e) => normalize(e))).length, 1);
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
