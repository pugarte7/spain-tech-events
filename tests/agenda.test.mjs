// Static pages, using the local snapshot and a fixed clock for boundary cases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eventPaths, SITE } from "../api/_discovery.js";
import { agendas } from "../scripts/agenda.mjs";
import { agendaHtml } from "../scripts/agenda-html.mjs";
import { revision, sitemap } from "../scripts/discovery.mjs";
import { KEY, changed } from "../scripts/indexnow.mjs";

const now = new Date("2027-01-03T17:00:00Z");
const event = (id, fields = {}) => ({
  id: String(id).padStart(10, "a"), date: "2027-01-05", start: "2027-01-05T18:00:00+01:00",
  title: `Taller ${id}`, city: "Madrid", type: "hackathon", topics: ["ai"], source: "sarao",
  description: "Never reproduce the supplied paragraph", url: `https://example.org/${id}`, ...fields,
});
const madrid = "/hackathons/madrid/";
const find = (pages, path) => pages.find(page => page.path.es === path);

test("only eight future events unlock a combination and its two URLs survive a quiet month", () => {
  const events = Array.from({ length: 8 }, (_, i) => event(i));
  const eight = agendas({ events }, {}, { now });
  const first = find(eight, madrid);
  assert.ok(first.indexable);
  assert.equal(first.path.en, "/en/hackathons/madrid/");
  assert.deepEqual(find(eight, "/eventos/madrid/inteligencia-artificial/").search, { ciudad: "Madrid", tema: "ai" });
  assert.equal(find(eight, "/eventos/madrid/inteligencia-artificial/").path.en, "/en/events/madrid/artificial-intelligence/");
  const active = event(8, { start: "2027-01-02", date: "2027-01-02", end: "2027-01-06" });
  const seven = [...events.slice(1), active, event(9, { training: true })];
  assert.equal(find(agendas({ events: seven }, {}, { now }), madrid), undefined);
  const old = { [madrid]: revision("old", null, "2027-01-01") };
  for (const remaining of [seven, []]) {
    const pages = agendas({ events: remaining }, old, { now });
    const quiet = find(pages, madrid);
    assert.deepEqual(quiet.path, first.path);
    assert.equal(quiet.indexable, false);
    for (const lang of ["es", "en"]) {
      const html = agendaHtml(quiet, pages, lang);
      assert.match(html, /name="robots" content="noindex"/);
      assert.ok(agendaHtml(pages[0], pages, lang).includes(`href="${first.path[lang]}"`));
    }
  }
  assert.ok(find(agendas({ events }, old, { now }), madrid).indexable);
});

test("agendas omit expired events, training, excluded sources, descriptions and unsafe links", () => {
  const events = [
    event(1, { training: true }), event(2, { date: "2027-01-02", start: "2027-01-02" }),
    event(3, { date: "2027-01-03", start: "2027-01-03T10:00:00Z", end: now.toISOString() }),
    event(4, { source: "omit" }), event(5, { via: "omit" }), event(6, { also_sources: ["omit"] }),
    event(7, { url: "javascript:void(0)" }),
    event(8, { title: 'R&D <img> "live"', free: true, register_url: "https://example.org/apply?a=1&b=2",
      also_sources: ["hackbarna", "developers.events"] }),
    event(9, { start: "2027-02-01", date: "2027-02-01", city: "Barcelona", price_min: 12, currency: "EUR" }),
    event(10, { start: "2027-01-03", date: "2027-01-03", online: true }),
    event(11, { start: "2027-01-05T16:00:00Z", city: null, cities: ["Valencia", "Madrid"] }),
  ];
  const pages = agendas({ events }, {}, { now, excluded: new Set(["omit"]) });
  const [entry] = pages;
  assert.deepEqual(entry.rows.map(row => row.e.id), [10, 11, 8, 9].map(n => event(n).id));
  assert.equal(entry.free, 1);
  assert.equal(find(pages, "/eventos/online/").rows.length, 1);
  assert.equal(find(pages, "/eventos/madrid/").rows.length, 2);
  assert.equal(find(pages, "/eventos/valencia/").rows.length, 1);
  const html = agendaHtml(entry, pages, "es");
  assert.doesNotMatch(html, /Never reproduce|javascript:|R&D <img>|"@type":"Event"/);
  assert.match(html, /R&#38;D &#60;img&#62; &#34;live&#34;/);
  assert.match(html, /href="https:\/\/example.org\/apply\?a=1&#38;b=2"/);
  assert.ok(html.indexOf("Enero de 2027") < html.indexOf("Febrero de 2027"));
  assert.match(html, /Desde 12\s€/);
  for (const source of ["Sarao", "HackBarna Digest", "developers.events", "CC BY-NC 4.0"]) {
    assert.ok(html.replaceAll("\u00a0", " ").includes(source));
  }
  const en = agendaHtml(find(pages, "/eventos/madrid/"), pages, "en");
  assert.match(en, /\/tarjetas\/\?ciudad=Madrid&#38;agenda=1&#38;idioma=en"/);
  assert.doesNotMatch(html, /idioma=en/);
  assert.match(en, /January 2027/);
  assert.match(en, /17:00/);
});

test("the next session skips events in progress and the list uses local dates and hours", () => {
  const events = [
    event(1, { date: "2027-01-02", start: "2027-01-02", end: "2027-01-03" }),
    event(2, { date: "2027-01-03", start: now.toISOString(), end: "2027-01-03T19:00:00Z" }),
    event(3, { date: "2027-01-04", start: "2027-01-04T17:00:00Z", region: "CN", city: "Las Palmas", free: true }),
  ];
  const pages = agendas({ events }, {}, { now });
  assert.equal(pages[0].next.id, events[2].id);
  const html = agendaHtml(pages[0], pages, "es");
  assert.match(html, /En curso hasta el 3 de enero/);
  assert.match(html, /El 4 de enero, <a href="#e-aaaaaaaaa3">Taller 3<\/a>/);
  assert.match(html, /<b>3<\/b>18:00/);
  const island = agendaHtml(find(pages, "/eventos/las-palmas/"), pages, "en");
  assert.match(island, /1 free event/);
  assert.match(island, /<b>4<\/b>17:00/);
});

test("a new build date leaves lastmod unchanged until the rendered content changes", () => {
  const a = revision("a", null, "2027-02-01");
  const b = revision("a", a, "2027-02-03");
  const c = revision("b", b, "2027-02-04");
  assert.deepEqual(a, b);
  assert.deepEqual(revision('a<span data-stars="45">45</span>', b, "2027-02-04"), b);
  const xml = sitemap([{ es: "/", en: "/en/" }], { "/": b, "/en/": c });
  assert.match(xml, /<lastmod>2027-02-01<\/lastmod>/);
  assert.match(xml, /<lastmod>2027-02-04<\/lastmod>/);
  assert.doesNotMatch(xml, /2027-02-03/);
  assert.deepEqual(changed(xml, "2027-02-04"), [`${SITE}/en/`]);
  assert.equal(readFileSync(`web/${KEY}.txt`, "utf8"), KEY);
});

test("both directories cover the real routes, with unique metadata, reciprocal languages and a clean sitemap", t => {
  const output = mkdtempSync(join(tmpdir(), "ste-agenda-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  for (const dir of ["evento/0000000000", "en/event/0000000000", "img"]) mkdirSync(join(output, dir), { recursive: true });
  const obsolete = ["evento/0000000000/index.html", "en/event/0000000000/index.html", "img/00000000000000000000.png"];
  for (const path of obsolete) writeFileSync(join(output, path), "expired");
  execFileSync(process.execPath, ["scripts/site.mjs", output]);
  for (const path of obsolete) assert.ok(!existsSync(join(output, path)));
  const read = path => readFileSync(join(output, path), "utf8");
  const route = path => read(path + "index.html");
  const xml = read("sitemap.xml");
  const entries = new Map([...xml.matchAll(/<url>\s*<loc>(.*?)<\/loc>([\s\S]+?)<\/url>/g)].map(m => [m[1], m[2]]));
  assert.equal(entries.size, xml.match(/<loc>/g).length);
  assert.doesNotMatch(xml, /\/api\/|\/tarjetas\/|noindex/);
  assert.equal(read("notices.txt"), readFileSync("data/NOTICES.md", "utf8"));
  const directories = { es: route("/eventos/"), en: route("/en/events/") };
  const registry = JSON.parse(readFileSync("data/search-pages.json", "utf8"));
  const data = JSON.parse(read("api/v1/events.json"));
  const selections = JSON.parse(read("api/v1/agenda.json"));
  const pages = agendas(data, registry);
  const titles = new Set(), descriptions = new Set();
  for (const path of ["/eventos/", "/eventos/madrid/", "/eventos/barcelona/", "/eventos/inteligencia-artificial/",
    "/eventos/ciberseguridad/", "/eventos/startups/", "/eventos/datos/", "/hackathons/", "/meetups/", "/conferencias/", "/eventos/networking/"])
    assert.ok(find(pages, path), path);
  for (const page of pages) {
    const ids = selections[new URLSearchParams(page.search)];
    assert.deepEqual(ids, page.rows.map(row => row.e.id), page.path.es);
    for (const [lang, path] of Object.entries(page.path)) {
      const html = route(path);
      assert.ok(directories[lang].includes(`href="${path}"`), path);
      assert.equal(html.match(/<h1\b/g)?.length, 1, path);
      assert.ok(html.includes(`<link rel="canonical" href="${SITE}${path}">`), path);
      assert.match(html, /property="og:image"/);
      for (const [re, set] of [[/<title>([^<]+)<\/title>/, titles], [/<meta name="description" content="([^"]+)"/, descriptions]]) {
        const value = html.match(re)[1];
        assert.ok(!set.has(value), value);
        set.add(value);
      }
      const entry = entries.get(SITE + path);
      assert.equal(!!entry, !html.includes('name="robots" content="noindex"'), path);
      assert.equal(!!entry, page.indexable);
      for (const [language, other] of Object.entries(page.path)) {
        const alternate = `rel="alternate" hreflang="${language}" href="${SITE}${other}"`;
        assert.ok(html.includes(alternate), path);
        if (entry) assert.ok(entry.includes(alternate), path);
      }
      const json = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
      assert.equal(json["@type"], "BreadcrumbList");
      assert.equal(json.itemListElement.at(-1).item, SITE + path);
      assert.deepEqual([...html.matchAll(/<li id="e-([^"]+)"/g)].map(m => m[1]), ids);
      assert.doesNotMatch(html, /"@type":\s*"Event"/);
    }
  }
  const selected = pages[0].rows.filter(row => row.detail);
  assert.ok(selected.length <= 35);
  assert.equal(entries.size, 2 + pages.filter(p => p.indexable).length * 2 + selected.length * 2);
  for (const { e, detail } of pages[0].rows) for (const [lang, path] of Object.entries(eventPaths(e.id))) {
    assert.equal(entries.has(SITE + path), !!detail, path);
    assert.equal(directories[lang].includes(`href="${path}"`), !!detail, path);
    assert.equal(existsSync(join(output, path, "index.html")), !!detail, path);
    if (!detail) continue;
    for (const id of e.also_ids ?? []) assert.ok(!existsSync(join(output, eventPaths(id)[lang], "index.html")));
    const html = route(path);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}${path}">`));
    for (const [code, other] of Object.entries(eventPaths(e.id))) {
      const alt = `rel="alternate" hreflang="${code}" href="${SITE}${other}"`;
      assert.ok(html.includes(alt) && entries.get(SITE + path).includes(alt));
    }
    assert.match(html, /property="og:image" content="https:\/\/spaintechevents.com\/img\/[0-9a-f]{20}\.png"/);
    assert.doesNotMatch(html, /InStock|EventScheduled|register_url|\?community=|\?event=/);
    assert.match(html, /href="https:\/\/creativecommons.org\/licenses\/by\/4.0\/"/);
    assert.ok(!e.register_url || e.register_url === e.url || !html.includes(e.register_url));
    assert.ok(!Object.hasOwn(registry, path), "the record of the site's own pages does not grow with each event");
  }
});
