// An event whose organiser has announced the month and not the day: found by every date, and no text names a day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { findEvents, handle } from "../api/mcp.js";
import { when } from "../api/_show.js";
import eventsApi from "../api/events.js";
import { SOURCES } from "../lib/sources/index.mjs";
import { parse as sarao } from "../lib/sources/sarao.mjs";
import { agendas } from "../scripts/agenda.mjs";
import { agendaHtml } from "../scripts/agenda-html.mjs";
import { build, dedupe, normalize } from "../scripts/events.mjs";
import { landing } from "../scripts/landing.mjs";

const now = new Date("2026-12-25T10:00:00Z"), at = (day) => ({ now: new Date(`${day}T10:00:00Z`) });
const announced = { source: "hackvigo", source_id: "2027", url: "https://hackvigo.test/", register_url: "https://hackvigo.test/registro",
  title: "HackVigo", city: "Vigo", month: "2027-03", free: true, approval: true, account: true, trusted: true, fallback_type: "hackathon",
  description: "Un fin de semana para construir algo en equipo.", verified: "2026-12-25" };
const campus = { titulo: "Hackathon IN+DEF · Edición Vigo", ficha: "https://sarao.test/in-def", ciudad: "Pontevedra", barrio: "Vigo",
  lugar: "Edificio CITEXVI, Campus de Lagoas-Marcosende", inicio: "2027-01-28T15:00:00+01:00", etiquetas: ["hackathon"], precio: "Gratis" };
const dated = (day, more = {}) => ({ source: "local", source_id: day, url: `https://example.org/${day}`, title: `Noche de Python ${day}`,
  start: day, city: "Vigo", trusted: true, fallback_type: "meetup", ...more });
const crawled = await build({ now, directory: [], sources: { reviewed: { crawl: () => [announced] },
  sarao: { crawl: () => sarao({ eventos: [campus] }) }, local: { crawl: () => [dated("2027-02-27"), dated("2027-03-13")] } } });
const [event] = crawled.events.filter((e) => e.date_precision);
const DAY = /\b(?:1|31) de marzo|\b(?:1|31) March|lun(?:es)?\b|mon(?:day)?\b/i;

test("Galicia and Vigo both give the hackathon with only a month and the one a feed lists under the province's capital", () => {
  for (const place of [{ region: "Galicia" }, { city: "Vigo" }])
    assert.deepEqual(findEvents(crawled, { ...place, type: "hackathon" }, { now }).events.map((e) => [e.title, e.city, e.date_precision]),
      [["Hackathon IN+DEF · Edición Vigo", "Vigo", undefined], ["HackVigo", "Vigo", "month"]]);
});

test("a reviewed listing corrects a feed's hours, keeps its identifier and counts as seen while the feed carries it", async () => {
  const feed = () => sarao({ eventos: [{ ...campus, fin: "2027-01-28T19:00:00+01:00", inscripcion: "https://in-def.test/" }] });
  const checked = { source: "indef", source_id: "vigo", url: "https://in-def.test/", title: campus.titulo, city: "Vigo", trusted: true,
    start: campus.inicio, end: "2027-01-29T19:00:00+01:00", fallback_type: "hackathon", verified: "2026-12-20" };
  // The order the job uses: the reviewed list before every feed.
  const order = Object.keys(SOURCES).filter((name) => ["reviewed", "sarao"].includes(name));
  const crawl = { reviewed: () => [checked], sarao: feed }, from = (names) => Object.fromEntries(names.map((name) => [name, { crawl: crawl[name] }]));
  const before = await build({ now, directory: [], sources: from(["sarao"]) });
  const { events } = await build({ now, directory: [], previous: before, sources: from(order) });
  assert.deepEqual(events.map((e) => [e.id, e.end, e.url, e.last_seen]),
    [[before.events[0].id, checked.end, checked.url, "2026-12-25"]]);
});

test("a month alone covers its days, sorts before them and expires with it", () => {
  assert.deepEqual([event.start, event.end], ["2027-03-01", "2027-03-31"]);
  assert.equal(normalize({ ...announced, month: "2028-02" }).end, "2028-02-29");
  for (const month of ["2027-13", "marzo", "2027-3", null]) assert.equal(normalize({ ...announced, month }), null, String(month));
  assert.deepEqual(findEvents(crawled, { city: "Vigo", from: "2027-02-20" }, { now }).events.map((e) => e.title),
    ["Noche de Python 2027-02-27", "HackVigo", "Noche de Python 2027-03-13"]);
  assert.equal(findEvents(crawled, { query: "hackvigo", from: "2027-03-20", to: "2027-03-21" }, { now }).total, 1);
  assert.deepEqual(["2027-03-31", "2027-04-01"].map((day) => findEvents(crawled, { query: "hackvigo" }, at(day)).total), [1, 0]);
});

test("the listing that has the day replaces the month alone, and another event does not", () => {
  const titles = (raw) => dedupe([event, normalize(raw)].map((e) => structuredClone(e))).map((e) => [e.title, e.start]);
  assert.deepEqual(titles(dated("2027-03-13", { title: "HackVigo 2027" })), [["HackVigo 2027", "2027-03-13"]]);
  assert.deepEqual(titles(dated("2027-03-13", { title: "Hackathon de Vigo", register_url: announced.register_url })), [["Hackathon de Vigo", "2027-03-13"]]);
  assert.equal(titles(dated("2027-03-13")).length, 2);
  assert.equal(titles(dated("2027-05-13", { title: "HackVigo 2027" })).length, 2, "another month needs a person to look");
});

test("no text says a day: the chat, the page, the card in both languages, the agenda and the home page", async (t) => {
  assert.equal(when(event), "marzo de 2027, día por confirmar");
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: { query: "hackvigo", view: "summary" } } };
  const { message, events: [summary] } = (await handle(crawled, call, { now })).result.structuredContent;
  assert.match(message, /1\. HackVigo\nmarzo de 2027, día por confirmar\. Vigo\. Gratis\nhttps:\/\/hackvigo\.test\/registro/);
  assert.match(summary.date_note, /name the month, never a day/);

  const piece = (name) => readFileSync(`api/_cards/${name}`, "utf8");
  const render = vm.runInNewContext(`${["pixels.js", "scenes.js", "words.js", "card.js"].map(piece).join(";")};
    (e, spanish) => { es = spanish; return { card: cardHtml(e), saved: savedItem(e, "") }; }`, { URL, navigator: {} });
  for (const [spanish, sheet, words, line] of [[true, "marzo", "Día por confirmar", "Marzo de 2027, día por confirmar"],
    [false, "March", "Day to be confirmed", "March 2027, day to be confirmed"]]) {
    for (const e of [event, { ...event, description: null }]) {
      const { card, saved } = render(e, spanish);
      assert.ok(card.includes(`<b>2027</b><span>${sheet}</span>`) && card.includes(words));
      assert.ok(saved.replace(/<[^>]+>/g, "").includes(line));
      assert.doesNotMatch(card + saved, DAY);
      assert.doesNotMatch(saved, /calendario=/, "no day to put in a calendar");
      assert.match(saved, /data-step="signup" href="https:\/\/hackvigo\.test\/registro"/, "and its page is still there");
    }
  }

  const pages = agendas(crawled, {}, { now }), [all] = pages;
  assert.equal(all.next.title, "Hackathon IN+DEF · Edición Vigo");
  for (const lang of ["es", "en"]) {
    const row = agendaHtml(all, pages, lang).match(new RegExp(`<li id="e-${event.id}">[^]*?</li>`))[0];
    assert.match(row, /<time datetime="2027-03"><b aria-hidden="true">–<\/b><\/time>/);
    assert.match(row, /Día por confirmar|Day to be confirmed/);
    assert.doesNotMatch(row, DAY);
  }
  const during = agendas({ events: [event] }, {}, at("2027-03-10"))[0];
  assert.deepEqual([during.rows[0].started, during.next], [false, undefined], "nobody knows whether it has begun");
  assert.doesNotMatch(landing("<!-- examples -->", { events: [event], generated_at: now.toISOString() }, { now: now.getTime() }), /HackVigo/);

  t.mock.method(globalThis, "fetch", async () => Response.json(crawled));
  const page = await (await eventsApi.fetch(new Request("https://spaintechevents.com/api/events?lugar=galicia&dnt=1"))).text();
  assert.match(page, /<strong>HackVigo<\/strong> \| marzo de 2027, día por confirmar \| Vigo \| Gratis/);
  assert.equal((await eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?calendario=${event.id}&dnt=1`))).status, 404);
  const signup = await (await eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?apuntar=${event.id}&dnt=1`))).text();
  assert.match(signup, /<p>marzo de 2027, día por confirmar \| Vigo \| Gratis \| Quien organiza aprueba cada inscripción<\/p>/);
  assert.match(signup, /Esta web pide una cuenta\.[^<]+elige y escribe la contraseña, nunca el agente\./);
  assert.match(signup, /El número del documento de identidad lo pregunta cada vez y no lo guarda, salvo que ella se lo pida\./);
  assert.match(signup, /Si el formulario pide que la respuesta sea suya, se lo dice y le enseña un borrador para que lo cambie/);
  const ask = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "event_registration", arguments: { id: event.id } } };
  const form = (await handle(crawled, ask, { now })).result.structuredContent;
  assert.deepEqual([form.platform, form.account_required], ["website", true]);
  assert.match(form.how, /^This site asks for its own account[^]+they sign in or create the account themselves[^]+choose and type the password/);
  assert.doesNotMatch(signup, DAY);
});
