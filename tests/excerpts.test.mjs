import { test } from "node:test";
import assert from "node:assert/strict";
import { datedElsewhere, excerpt, limitsCopies, upToSentence, withoutHeading } from "../lib/excerpts.mjs";
import { normalize, reread } from "../scripts/events.mjs";

const event = (over = {}) => ({ source: "agendas", url: "https://example.org/e/1", title: "Builders Breakfast",
  start: "2027-01-18T09:00:00+01:00", end: "2027-01-18T11:00:00+01:00", ...over });
const BODY = "Empieza la semana con otras personas que crean productos, un café y una demo corta de lo que estás haciendo.";

test("a description starts at what the title and the date do not say", () => {
  for (const text of [`Builders Breakfast · Lunes 18 de enero ${BODY}`, `BUILDERS BREAKFAST: ${BODY}`, `18 de enero de 2027 | 9:00 h. ${BODY}`,
    `Builders Breakfast. Monday, January 18, 2027, 09:00 - 11:00h ${BODY}`, `18/01/2027 · ${BODY}`, `18.01.27 · Madrid ${BODY}`,
    `Créditos ECTS: 2 créditos ECTS Duración: 20 horas Matrícula: 84,70 € 1. OBJETIVOS ${BODY}`]) assert.equal(withoutHeading(text, event({ city: "Madrid" })), BODY, text);
});

test("a title or a date that belongs to the sentence stays", () => {
  for (const [title, text] of [["KubeCon Europe 2027", "KubeCon Europe es la conferencia europea de la Cloud Native Computing Foundation, con charlas y talleres."],
    ["CESINF 2027", "Cesinf XII: congreso de estudiantes de ingeniería informática. Tres días de charlas de divulgación."],
    ["eMobility Expo World Congress 2027", "eMobility Expo World Congress - MOW brings together all the stakeholders of comprehensive mobility in Málaga."],
    ["Smart City Expo World Congress 2027", "Smart City Expo World Congress (SCEWC) es el principal evento internacional sobre innovación urbana."],
    ["Builders Breakfast", "Builders Breakfast · Lunes 18 de enero"]]) assert.equal(withoutHeading(text, event({ title })), text);
  // Another day, another hour or a range of days is information.
  for (const text of [`19 de enero · ${BODY}`, `18 de enero, 19:30 h. ${BODY}`, `18-20 January · ${BODY}`]) assert.equal(withoutHeading(text, event()), text);
});

test("a long description ends with a sentence", () => {
  const sentence = "Hablamos con la Dra. García de modelos de lenguaje en producción. ", long = sentence.repeat(20).trim();
  const cut = excerpt(long, event());
  assert.ok(cut.length > 700 && cut.length <= 800);
  assert.ok(cut.endsWith("en producción."));
  // Without a sentence that fits, it ends with a whole word and says that it goes on.
  const words = excerpt("palabra ".repeat(200).trim(), event());
  assert.ok(words.length <= 800 && words.endsWith("palabra…"));
  assert.equal(upToSentence("Una frase corta", 800), "Una frase corta");
  // A calendar that cut the text itself leaves half a word.
  const half = `${sentence.repeat(7)}Y después habrá un colo…`;
  assert.ok(excerpt(half, event()).endsWith("en producción."));
});

test("a site that limits copying keeps the short extract", () => {
  const long = "Builders Breakfast. Una frase de prueba sobre inteligencia artificial. ".repeat(20).trim();
  for (const over of [{ source: "meetup-groups" }, { url: "https://www.meetup.com/g/events/1" }, { source: "eventbrite" }, { url: "https://www.ted.com/tedx/events/1" }, { source: "cibernarium" }]) {
    assert.ok(limitsCopies(event(over)));
    assert.equal(excerpt(long, event(over)), `${long.slice(0, 399)}…`);
  }
  assert.ok(!limitsCopies(event()) && !limitsCopies(event({ url: "https://notmeetup.com/1" })));
});

test("the index stores the extract, without contacts in any part of it", () => {
  const text = `${"Taller de Python y datos con ejemplos reales. ".repeat(12)}Dudas en hola@example.org o en el 612 345 678. Trae tu portátil.`;
  const stored = normalize({ source: "agendas", source_id: "1", title: "Taller de Python", start: "2027-01-18T18:00:00+01:00", url: "https://example.org/e/1", city: "Madrid", description: text });
  assert.ok(stored.description.length > 500);
  assert.doesNotMatch(stored.description, /@|612/);
  assert.equal(reread(structuredClone(stored)).description, stored.description);
});

test("a text that names an earlier edition is about that one", () => {
  const next = { title: "MERGE Madrid 2027", start: "2027-10-26", end: "2027-10-28" };
  assert.ok(datedElsewhere("MERGE Madrid 2026 (Oct 27-29): the conference where banks and regulators meet.", next));
  assert.ok(!datedElsewhere("MERGE Madrid 2027 follows MERGE Madrid 2026, which had 5,000 attendees.", next));
  assert.ok(!datedElsewhere("Todas las novedades de la .NET Conf 2026, contadas por la comunidad.", { title: ".NET Conf 2026 Zaragoza", start: "2027-01-22" }));
  assert.ok(!datedElsewhere("El curso empieza el 24 de mayo, con inscripción del 1 al 15 de abril.", { title: "Curso", start: "2027-04-01" }));
});

test("the free evening before a conference does not make the conference free", () => {
  const description = "BilboStack regresa a Bilbao con dos días de actividades.\n\n- **Viernes, 29 de enero:** La Previa se celebra en el Edificio Ensanche. Este evento gratuito incluye tres charlas.\r\n" +
    "- **Sábado, 30 de enero:** La conferencia principal tiene lugar en el Palacio Euskalduna, con dos pistas y ocho charlas.";
  const on = (start, over) => normalize(event({ source: "confwatch", title: "Bilbostack 2027", start, end: null, city: "Bilbao", trusted: true, description, ...over })).free;
  assert.equal(on("2027-01-30"), null);
  assert.equal(on("2027-01-29"), true);
  assert.equal(on("2027-01-30", { description: "Lunes, 1 de febrero: charla. Martes, 2 de febrero: taller gratuito, evento gratuito." }), true, "days that are not its own say nothing");
});
