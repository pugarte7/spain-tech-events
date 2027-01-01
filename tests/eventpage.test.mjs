import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clock, eventDetails, eventPage, SITE } from "../api/_discovery.js";
import { gone } from "../api/_gone.js";
import { pilot, saraoLink } from "../api/_sarao.js";
import * as sarao from "../lib/sources/sarao.mjs";
import { agendas } from "../scripts/agenda.mjs";
import { agendaHtml } from "../scripts/agenda-html.mjs";
import { eventHtml } from "../scripts/event-html.mjs";
import { drawImages, eventImage, eventSvg } from "../scripts/event-image.mjs";
import { build } from "../scripts/events.mjs";

const time = clock(new Date("2027-01-04T10:00Z")), id = "483a253645";
const source = { page_ids: Object.keys(pilot) };
const index = { generated_at: time.now.toISOString(), sources: { sarao: source } };
const base = { id, source: "sarao", via: "sarao", last_seen: time.today, title: "Not for republication", date: "2027-01-08",
  start: pilot[id].start, end: pilot[id].end, city: "Sevilla", url: saraoLink(pilot[id].slug), register_url: "https://other.example/tickets",
  organizer: "Not for republication", description: "Not for republication", community_id: "hidden", also_ids: ["0123456789"] };
const details = (fields = {}) => ({ ...eventPage(index, base, time), ...fields });
function page(key = id, lang = "es") {
  const entry = pilot[key];
  const detail = { ...entry, id: key, title: lang === "en" && entry.en || entry.title, date: entry.start.slice(0, 10) };
  return eventHtml(detail, lang, { trail: [["Inicio", "/"]], image: "/img/x.png", generated: index.generated_at });
}
const schema = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)]
  .map(m => JSON.parse(m[1])).find(s => s["@type"] === "Event");

test("only the 35 reviewed primary identities can link a current, unmixed observation", () => {
  assert.equal(source.page_ids.length, 35);
  assert.equal(new Set(Object.values(pilot).map(p => p.slug)).size, 35);
  assert.equal(eventDetails(index, base, time).web_url, SITE + "/evento/" + id + "/");
  for (const fields of [{ id: "0123456789" }, { id: "1234567890" }, { url: base.url + "-other" },
    { date: "2027-01-09" }, { start: "2027-01-08T10:00Z" }, { last_seen: "2027-01-03" }, { source: "other" },
    { via: "other" }, { also_sources: ["other"] }, { also: ["https://other.example"] }, { training: true },
    { page_read: {} }, { price_read: {} }, { venue_last_seen: "2027-01-04" }]) {
    const e = { ...base, ...fields };
    assert.equal(eventPage(index, e, time), null, JSON.stringify(fields));
    assert.equal(eventDetails(index, e, time).web_url, SITE + "/?event=" + e.id);
  }
  for (const status of [{}, { ...source, stale: true }, { ...source, warning: "partial" }, { ...source, error: "failed" }])
    assert.equal(eventPage({ ...index, sources: { sarao: status } }, base, time), null);
  assert.equal(eventPage(index, base, clock(new Date(base.end))), null);
});

test("a daily read cannot approve a new item, changed terms, changed data or a retained listing", async () => {
  const fresh = { ficha: base.url, titulo: "Innovation Brekkie", inicio: base.start, fin: base.end, ciudad: base.city };
  const feed = { eventos: [fresh], web: "https://saraoia.com", condiciones: "test" };
  const read = async (crawl, previous) => build({ now: time.now, previous, directory: [], sources: { sarao: { ...sarao, crawl } },
    http: { text: async () => { throw Error("offline"); }, json: async () => feed } });
  // Supply an already checked raw feed to the normal daily pipeline.
  const first = await read(async () => ({ records: sarao.parse(feed), pageIds: [id] }));
  assert.deepEqual(first.sources.sarao.page_ids, [id]);
  const changed = await read(sarao.crawl, first);
  assert.deepEqual(changed.sources.sarao.page_ids, []);
  const down = await read(async () => { throw Error("offline"); }, first);
  assert.equal(down.events.length, 1);
  assert.deepEqual(down.sources.sarao.page_ids, []);
  const fingerprint = sarao.fingerprint(feed, fresh);
  assert.notEqual(fingerprint, sarao.fingerprint({ ...feed, condiciones: "changed" }, fresh));
  for (const field of ["ficha", "ficha_en", "titulo", "inicio", "fin", "lugar", "ciudad", "barrio", "precio", "etiquetas", "descripcion"])
    assert.notEqual(fingerprint, sarao.fingerprint(feed, { ...fresh, [field]: "changed" }));
});

test("the two agendas link the reviewed event, other listings still go straight to their own site", () => {
  const other = { ...base, id: "abcde12345", source: "other", via: "other", title: "Other event" };
  const pages = agendas({ ...index, events: [base, other] }, {}, { now: time.now });
  for (const lang of ["es", "en"]) {
    const agenda = agendaHtml(pages[0], pages, lang);
    const path = lang === "es" ? "/evento/" : "/en/event/";
    assert.ok(agenda.includes('class="event" href="' + path + id + '/"'));
    assert.ok(agenda.includes('class="event" href="' + other.register_url + '" rel="external noopener"'));
    assert.ok(!agenda.includes("Not for republication"));
    assert.ok(!agenda.includes(path + other.id));
    const html = page(id, lang);
    const firstExternal = html.match(/<a [^>]*href="(https:[^"]+)"/)[1];
    assert.equal(firstExternal, saraoLink(pilot[id].slug, lang));
    assert.ok(html.includes('href="https://saraoia.com">Sarao</a>'));
    assert.match(html, /creativecommons.org\/licenses\/by\/4.0/);
    const calendar = decodeURIComponent(html.match(/data:text\/calendar;charset=utf-8,([^"]+)/)[1]).replaceAll("\r\n ", "");
    assert.ok(calendar.includes("URL:" + firstExternal));
    assert.match(calendar, /CC BY 4.0/);
    assert.doesNotMatch(JSON.stringify(details()) + html + calendar + eventSvg(details(), lang),
      /Not for republication|other\.example|0123456789|hidden-community|register_url|community_id|InStock|EventScheduled/);
    const data = schema(html);
    assert.equal(data.url, SITE + path + id + "/");
    assert.equal(data.startDate, base.start);
    assert.equal(data.location.address.streetAddress, "C. el Silencio 4");
    assert.equal(data.offers, undefined);
  }
});

test("date ranges and restrictions take precedence over placeholders, including in calendars and previews", () => {
  for (const key of ["fcb99a18ca", "4b6b8f3722", "7572701292", "18f30ca3e9", "b94eead546", "e1ea5291d7"]) {
    const html = decodeURIComponent(page(key));
    assert.match(html, /DTSTART;VALUE=DATE:/);
    assert.doesNotMatch(html, /09:00|T090000|T070000|T080000/);
    assert.equal(schema(html), undefined);
  }
  assert.match(page("55fb0a3071"), /Solo lista de espera/);
  assert.match(decodeURIComponent(page("55fb0a3071")), /DTEND;VALUE=DATE:20270227/);
  assert.match(page("18f30ca3e9", "en"), /Waiting list only/);
  assert.match(page("6a434ca0e1", "en"), /Selection required/);
  assert.match(page("a25e531b09"), /Por anunciar/);
  assert.match(page("7fd1e4302e"), /15 de enero/);
  for (const key of ["55fb0a3071", "a25e531b09", "8d73700880", "84cf012f4f", "b1804f688f"])
    assert.equal(schema(page(key)), undefined);
});

test("an excluded or obsolete address gives a generic noindex 404 without names, metadata or aliases", async () => {
  const answer = gone("/evento/0123456789/index.html"), html = await answer.text();
  assert.equal(answer.status, 404);
  assert.match(html, /name="robots" content="noindex"/);
  assert.doesNotMatch(html, /0123456789|canonical|og:|application\/ld\+json/);
  assert.match(html, /href="\/eventos\/"/);
  assert.match(await gone("/en/event/0123456789/").text(), /Event page unavailable/);
  const cut = gone("/evento/0123456789");
  assert.deepEqual([cut.status, cut.headers.get("location")], [308, "/evento/0123456789/"]);
  for (const other of ["/", "/evento/", "/evento/nope/", "/evento/0123456789/x", "/en/evento/0123456789/"]) assert.equal(gone(other), null, other);
});
test("the preview holds any title, and its address changes only when it does", () => {
  const lines = title => [...eventSvg(details({ title }), "es").matchAll(/font-family="Fraunces" font-size="(\d+)"[^>]*>([^<]*)/g)].map(m => [Number(m[1]), m[2]]).slice(0, -1);
  assert.deepEqual(lines("🚀 Bilbao AI"), [[88, "Bilbao AI"]]);
  const long = lines("Congreso internacional sobre la transformación del empleo público ante la automatización y la inteligencia artificial en las administraciones de toda España y Europa durante la próxima década y las siguientes");
  assert.ok(long.length === 5 && long.at(-1)[1].endsWith("…"), JSON.stringify(long));
  assert.equal(lines("Hiperpersonalizacionautomatizadadeextremoaextremo").at(-1)[1].endsWith("…"), true);
  assert.equal(eventImage(details(), "es").path, eventImage(details({ spots_left: 3 }), "es").path);
  assert.notEqual(eventImage(details(), "es").path, eventImage(details({ city: "Bilbao" }), "es").path);
  assert.notEqual(eventImage(details(), "es").path, eventImage(details(), "en").path);
});

// The daily reading of the owner's computer runs these tests on a clone with nothing installed.
const installed = await import("@resvg/resvg-js").then(() => true, () => false);
test("the pictures are drawn at the size the networks ask for, with a date that uploads each one once", { skip: !installed && !process.env.CI }, async t => {
  const dest = mkdtempSync(join(tmpdir(), "ste-img-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));
  const image = eventImage(details(), "es");
  await drawImages([image, image], dest);
  const png = readFileSync(join(dest, image.path));
  assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 1200, 630]);
  assert.ok(png.length > 15000, "the letters are drawn");
  assert.equal(statSync(join(dest, image.path)).mtimeMs, 0);
});
