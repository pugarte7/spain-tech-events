import { test } from "node:test";
import assert from "node:assert/strict";
import { addDetails, cleanText, detailsOf, languageNamed } from "../api/_details.js";
import { findEvents, listFilters, QueryError } from "../api/_discovery.js";
import { dedupe, normalize, reread } from "../scripts/events.mjs";
import { tools } from "../api/mcp.js";

const read = (description, title = "Taller de Python", more = {}) => detailsOf({ title, description, date: "2027-02-10", ...more });

test("each datum is what the text says, with its words", () => {
  const cases = [
    ["La charla será en inglés.", "languages", ["en"], /en inglés/],
    ["Nivel: intermedio.", "level", "intermediate", /Nivel: intermedio/],
    ["Curso de 20 horas.", "duration_hours", 20, /20 horas/],
    ["Inscripciones hasta el 5 de febrero de 2027.", "signup_until", "2027-02-05", /5 de febrero/],
    ["Aforo máximo: 40 personas.", "capacity", 40, /40 personas/],
    ["Precio: 25 €.", "price_min", 25, /25 €/],
    ["Entrada gratuita.", "free", true, /gratuita/i],
    ["Se entregará certificado de asistencia.", "certificate", true, /certificado/],
    ["Al terminar habrá pizza y cerveza.", "food", true, /pizza/],
    ["Taller para chavales de 8 a 12 años.", "min_age", 8, /8 a 12 años/],
    ["Hay que traer portátil.", "requirements", "Hay que traer portátil", /portátil/],
  ];
  for (const [text, field, value, words] of cases) {
    const got = read(text);
    assert.deepEqual(got[field], value, text);
    assert.match(got.evidence[field], words, text);
  }
});

test("a doubt leaves the field empty", () => {
  assert.equal(read("Premios de 5.000 €.").price_min, undefined);
  assert.notEqual(read("Examen en inglés.").language_basis, "stated");
  assert.equal(read("Plazas limitadas.").capacity, undefined);
  assert.equal(read("Somos más de 300 personas.").capacity, undefined);
  assert.equal(read("Paper deadline: Feb. 1, 2027.").signup_until, undefined, "a call for papers is not the sign-up");
  assert.equal(read("El curso proporcionará conocimientos básicos de Power BI.").requirements, undefined);
  assert.equal(read("Una comunidad con 8 años.").min_age, undefined);
  assert.equal(read("Inscripciones hasta el 5 de marzo de 2027.").signup_until, undefined, "never after the event");
});

test("a description loses the page around it, and is empty when it only repeats the title", () => {
  assert.equal(cleanText("**Hola** [aquí](https://example.org) &iquest;vienes? Leer más"), "Hola aquí ¿vienes?");
  assert.equal(cleanText("Taller de Python", "Taller de Python"), "");
  assert.equal(cleanText("Fecha  Horario Lugar Calendar iCalendar Outlook 365 Objetivos: usar Copilot&reg;"), "Objetivos: usar Copilot®");
});

test("what a source gives as data wins over what a text says", () => {
  const event = addDetails({ capacity: 80, free: true, languages: ["es"], language_basis: "text" }, read("Aforo máximo: 40 personas. Precio: 25 €. La charla será en inglés."));
  assert.deepEqual([event.capacity, event.free, event.price_min, event.languages, event.language_basis], [80, true, undefined, ["en"], "stated"]);
  assert.deepEqual(Object.keys(event.evidence), ["languages"]);
});

const raw = (over) => ({ source: "luma", url: "https://luma.com/" + over.source_id, title: "Taller de Python", start: "2027-02-10T18:00", city: "Madrid", trusted: true, ...over });
const env = { now: new Date("2027-02-01T12:00:00Z") };
const index = (rows) => ({ events: rows.map(normalize), generated_at: env.now.toISOString() });

test("language and level are filters, and a spoken language is a word one can search", () => {
  const all = index([raw({ source_id: "en", description: "La charla será en inglés. Nivel: avanzado." }), raw({ source_id: "es", title: "Charla de Rust", description: "Una charla en la que veremos cómo empezar con el lenguaje y sus herramientas." }),
    raw({ source_id: "todos", title: "Charla de Go", description: "Para todos los niveles." })]);
  const ids = (args) => findEvents(all, args, env).events.map((e) => e.url.split("/").pop()).sort();
  assert.deepEqual(ids({ language: "en" }), ["en"]);
  assert.deepEqual(ids({ language: "inglés" }), ["en"]);
  assert.deepEqual(ids({ query: "english" }), ["en"]);
  assert.deepEqual(ids({ level: "advanced" }), ["en", "todos"]);
  assert.throws(() => findEvents(all, { language: "klingon" }, env), QueryError);
  assert.equal(listFilters(all, env).levels.advanced, 1);
  const schema = tools().find((t) => t.name === "find_events").inputSchema.properties;
  assert.ok(schema.language.enum.includes("eu") && schema.level.enum.includes("beginner"));
  assert.deepEqual([languageNamed("Euskara"), languageNamed("ca"), languageNamed("python")], ["eu", "ca", null]);
});

test("doubtful events come last, and a passed deadline is not open", () => {
  const all = index([raw({ source_id: "duda", title: "TEDxCasco Antiguo", start: "2027-02-05" }), raw({ source_id: "tarde", description: "Inscripciones hasta el 20 de enero de 2027." }), raw({ source_id: "si", title: "Charla de Rust", start: "2027-02-12" })]);
  const urls = (args) => findEvents(all, args, env).events.map((e) => e.url.split("/").pop());
  assert.deepEqual(urls({}), ["tarde", "si", "duda"]);
  assert.deepEqual(urls({ open: "true" }), ["si", "duda"]);
  assert.equal(findEvents(all, {}, env).events[2].borderline, true);
});

test("two listings of one event join what each says, and an event kept from before is read again", () => {
  const [one, ...rest] = dedupe([normalize(raw({ source_id: "1", description: "Nivel: básico. Un taller de Python para empezar." })), normalize(raw({ source: "meetup", source_id: "2", url: "https://www.meetup.com/x/events/2/", description: "Aforo máximo: 40 personas." }))]);
  assert.equal(rest.length, 0);
  assert.deepEqual([one.level, one.capacity, Object.keys(one.evidence).filter((k) => k !== "languages").sort()], ["beginner", 40, ["capacity", "level"]]);
  const kept = reread({ id: "x", title: "Taller de Claude Code", description: "Nivel: básico.", date: "2027-02-10", start: "2027-02-10", topics: [], keywords: ["english"], type: "event" });
  assert.deepEqual([kept.topics, kept.keywords, kept.level], [["ai"], ["claude"], "beginner"]);
});
