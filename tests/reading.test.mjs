// How sites are read: one name, a stop at the first refusal, the pauses that
// each robots.txt asks for, and a switch for the sites that may have to go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { AGENT, client } from "../lib/http.mjs";
import { offTopic } from "../lib/classify.mjs";
import { LOOKED_AT, UNREAD, closedHosts, remember } from "../lib/refusals.mjs";
import { OFF, SITES, allowedIndex, sourcesOff, switchedOff } from "../api/_reading.js";
import { eventRegistration, findEvents } from "../api/mcp.js";
import { SOURCES } from "../lib/sources/index.mjs";
import { build, normalize } from "../scripts/events.mjs";

const status = (code) => new Response("", { status: code });

test("every request says what it is, and only the browser of three sites names another", async () => {
  let sent;
  await client({ interval: 0, fetchImpl: async (url, { headers }) => { sent = headers; return new Response("ok"); } }).text("https://a.test/");
  assert.equal(sent["user-agent"], AGENT);
  assert.equal(AGENT, "events-index-bot/1.0");
  // tests/browserhosts.test.mjs says which sites the browser is for.
  for (const dir of ["../lib/", "../lib/sources/", "../scripts/", "../api/"])
    for (const name of readdirSync(new URL(dir, import.meta.url)).filter((n) => /\.m?js$/.test(n) && dir + n !== "../lib/http.mjs"))
      assert.doesNotMatch(readFileSync(new URL(dir + name, import.meta.url), "utf8"), /Mozilla\/|AppleWebKit/, dir + name);
});

test("a site that refuses is not asked again in the run, whichever source wants it", async () => {
  for (const code of [401, 403, 405]) {
    const asked = [];
    const http = client({ interval: 0, fetchImpl: async (url) => { asked.push(url); return url.includes("no.test") ? status(code) : new Response("ok"); } });
    await assert.rejects(http.text("https://no.test/a"), (e) => e.status === code);
    await assert.rejects(http.text("https://no.test/b"), (e) => e.status === code);
    assert.equal(await http.text("https://yes.test/"), "ok");
    assert.deepEqual(asked, ["https://no.test/a", "https://yes.test/"]);
    assert.deepEqual([...http.refused], [["no.test", code]]);
  }
});

test("a page that is missing or a server that is down is not a refusal", async () => {
  const http = client({ interval: 0, tries: 1, fetchImpl: async (url) => status(url.endsWith("gone") ? 404 : 503) });
  await assert.rejects(http.text("https://a.test/gone"));
  await assert.rejects(http.text("https://a.test/down"));
  assert.equal(http.refused.size, 0);
});

test("seven days of refusals close a site until someone looks", async () => {
  let kept = {};
  for (let day = 1; day <= 6; day++) kept = remember(kept, { refused: new Map([["no.test", 403]]) }, `2027-01-0${day}`);
  // A second run in the same day is not another day.
  kept = remember(kept, { refused: new Map([["no.test", 403]]) }, "2027-01-06");
  assert.deepEqual(kept, { "no.test": { status: 403, since: "2027-01-01", last: "2027-01-06", days: 6 } });
  assert.equal(closedHosts(kept).size, 0);
  kept = remember(kept, { refused: new Map([["no.test", 403]]) }, "2027-01-07");
  assert.deepEqual([...closedHosts(kept)], ["no.test"]);
  let asked = 0;
  const http = client({ interval: 0, closed: closedHosts(kept), fetchImpl: async () => { asked++; return new Response("ok"); } });
  await assert.rejects(http.text("https://no.test/"), /waiting for someone to look: no\.test/);
  assert.equal(asked, 0);
  assert.deepEqual(remember(kept, http, "2027-01-08"), kept, "a site that is not asked stays closed");
  LOOKED_AT["no.test"] = "2027-01-08";
  try {
    assert.equal(closedHosts(kept).size, 0);
    assert.deepEqual(remember(kept, { refused: new Map([["no.test", 403]]) }, "2027-01-09")["no.test"].days, 1);
  } finally { delete LOOKED_AT["no.test"]; }
  assert.deepEqual(remember(kept, { answered: new Set(["no.test"]) }, "2027-01-08"), {}, "an answer clears the count");
});

test("the index carries the refusals to the next run", async () => {
  const now = new Date("2027-01-02T08:00:00Z"), sources = { a: { crawl: async (http) => { await http.text("https://no.test/"); return []; } } };
  const http = () => client({ interval: 0, fetchImpl: async () => status(403) });
  const first = await build({ sources, directory: [], now, http: http() });
  assert.deepEqual(first.refusals, { "no.test": { status: 403, since: "2027-01-02", last: "2027-01-02", days: 1 } });
  assert.match(first.sources.a.error, /403 no\.test/);
  const second = await build({ sources, directory: [], now: new Date("2027-01-03T08:00:00Z"), http: http(), previous: first });
  assert.equal(second.refusals["no.test"].days, 2);
});

test("ACCIÓ gets the fifteen seconds it asks for", async () => {
  const waits = [], real = globalThis.setTimeout;
  globalThis.setTimeout = (run, ms, ...rest) => { waits.push(ms); return real(run, 0, ...rest); };
  try {
    const http = client({ interval: 1200, fetchImpl: async () => new Response("ok") });
    await http.text("https://agenda.accio.gencat.cat/a");
    await http.text("https://other.test/");
  } finally { globalThis.setTimeout = real; }
  assert.deepEqual(waits.filter((ms) => ms === 15_000 || ms === 1200), [15_000, 1200]);
});

test("sites whose terms forbid it are never asked, and what came from them leaves", async () => {
  let asked = 0;
  const http = client({ interval: 0, fetchImpl: async () => { asked++; return new Response("ok"); } });
  for (const host of UNREAD) await assert.rejects(http.text(`https://${host}/`), /not read/);
  assert.equal(asked, 0);
  assert.equal(http.refused.size, 0);
  for (const name of ["odoo", "globalai", "devpost", "meetup", "meetup-cities"]) assert.ok(!Object.hasOwn(SOURCES, name), name);
  const old = { ...normalize({ source: "conference-sites", source_id: "g", title: "Python Fest 2027", url: "https://grafana.com/x", start: "2027-03-01", city: "Madrid", trusted: true }),
    via: "conference-sites", last_seen: "2027-01-01" };
  const index = await build({ sources: { "conference-sites": { crawl: async () => [] } }, directory: [], now: new Date("2027-01-02T08:00:00Z"), http, previous: { events: [old] } });
  assert.equal(index.count, 0);
});

test("one change turns a site off everywhere", async () => {
  assert.deepEqual(OFF, ["eventbrite", "ismsforum"]);
  for (const [site, { sources }] of Object.entries(SITES))
    for (const name of sources) assert.equal(Object.hasOwn(SOURCES, name), !OFF.includes(site), name);
  assert.deepEqual(sourcesOff(["ted", "luma"]).slice(0, 2), ["tedx", "luma"]);
  for (const [site, host] of [["luma", "api.lu.ma"], ["luma", "luma.com"], ["eventbrite", "www.eventbrite.es"], ["ted", "www.ted.com"], ["ismsforum", "ismsforum.com"], ["dimedu", "peremarques.net"]])
    assert.ok(switchedOff(host, [site]) && !switchedOff(host, []), host);
  assert.ok(!switchedOff("tedxmalaga.com", ["ted"]) && !switchedOff("notluma.com", ["luma"]));
  OFF.push("luma");
  try {
    await assert.rejects(client({ interval: 0, fetchImpl: async () => new Response("ok") }).text("https://api.lu.ma/x"), /not read/);
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const index = { generated_at: new Date().toISOString(), sources: {}, events: [{ id: "cccccccc01", title: "Noche de Python", date: day, start: day, url: "https://luma.com/k8s", source: "luma" }] };
    const form = await eventRegistration(index, { id: "cccccccc01" }, { fetch: () => assert.fail("Luma was asked") });
    assert.deepEqual([form.platform, form.questions, form.account_required], ["luma", undefined, false]);
  } finally { OFF.pop(); }
});

test("direct links, old answers and redirects cannot reach a disabled site", async () => {
  for (const host of ["www.eventbrite.es", "tickets.eventbrite.co.uk.:8443", "EVENTBRITE.com.", "www.ismsforum.es", "ismsforum.com:8080"]) {
    const calls = [], stored = [];
    const answers = { get: ([url]) => { if (!url.startsWith("https://a.test/")) return { text: "previous answer" }; },
      set: (...args) => stored.push(args) };
    const http = client({ interval: 0, answers, fetchImpl: async (url, init) => {
      calls.push([url, init.redirect]);
      return Response.redirect(url.endsWith("/a") ? "https://a.test/b" : `https://${host}/final`, 307);
    } });
    for (const url of [`https://${host}/page`, "https://a.test/a"])
      await assert.rejects(http.text(url), e => e.unasked && e.status === 403);
    assert.deepEqual(calls, [["https://a.test/a", "manual"], ["https://a.test/b", "manual"]]);
    assert.deepEqual([stored, [...http.refused], [...http.failed]], [[], [], []]);
  }
});

test("allowed redirects still work and do not forward credentials to a different host", async () => {
  const calls = [];
  const http = client({ interval: 0, fetchImpl: async (url, init) => {
    calls.push([url, init.method, init.body, new Headers(init.headers).get("authorization")]);
    if (url.endsWith("/a")) return new Response(null, { status: 307, headers: { location: "/next" } });
    if (url.endsWith("/next")) return Response.redirect("https://other.test/end", 303);
    return new Response("ok");
  } });
  assert.equal(await http.text("https://a.test/a", { authorization: "local" }, { id: 1 }), "ok");
  assert.deepEqual(calls, [["https://a.test/a", "POST", '{"id":1}', "local"], ["https://a.test/next", "POST", '{"id":1}', "local"],
    ["https://other.test/end", "GET", undefined, null]]);
});

test("the registration tool returns the ticket link without following it, even indirectly", async () => {
  const id = "aaaabbbb01", now = new Date("2027-01-03T08:00:00Z");
  const event = { id, title: "Python", date: "2027-02-01", start: "2027-02-01", source: "calendar", url: "https://a.test/" };
  const calls = [], env = { now, fetch: async (url, init) => {
    calls.push([url, init.redirect]);
    return Response.redirect("https://www.eventbrite.es/e/1234567890");
  } };
  const form = register_url => eventRegistration({ generated_at: now.toISOString(), sources: {}, events: [{ ...event, register_url }] }, { id }, env);
  for (const url of ["https://www.eventbrite.es/e/1234567890", "https://ismsforum.com/eventos/1/"])
    assert.equal((await form(url)).register_url, url);
  assert.deepEqual(calls, []);
  await assert.rejects(form("https://lu.ma/sample"), /not read: www\.eventbrite\.es/);
  assert.deepEqual(calls, [["https://api.lu.ma/url?url=sample", "manual"]]);
});

test("another calendar can link to tickets without importing old details or prices, even during outages", async () => {
  const now = new Date("2027-01-03T08:00:00Z");
  const row = (source, id, url) => ({ source, source_id: id, title: `Python ${id}`, url, start: `2027-02-0${id}`, city: "Madrid", trusted: true });
  const tickets = "https://tickets.eventbrite.es/e/1", forum = "https://ismsforum.com/eventos/2/";
  const listing = row("developers.events", 1, tickets);
  const independent = { ...row("calendar", 2, "https://a.test/"), register_url: forum, free: true };
  const old = raw => ({ ...normalize(raw), via: raw.source, last_seen: "2027-01-02" });
  const archived = { version: 3, rules: 4, generated_at: "2027-01-02T08:00:00Z", sources: { eventbrite: {}, ismsforum: {} },
    refusals: { "www.eventbrite.es": { status: 405 } }, events: [
      { ...old(listing), free: false, price_min: 3.56, currency: "EUR", price_read: "2027-01-02" }, old(independent),
      old(row("eventbrite", 3, tickets)), old(row("ismsforum", 4, forum)),
      { ...old(row("calendar", 5, "https://a.test/5")), also_sources: ["eventbrite"], description: "mixed" },
    ] };
  const asked = [];
  const http = { text: async url => { asked.push(url); throw new Error("offline"); } };
  const blocked = { crawl: () => { asked.push("disabled"); return []; } };
  const check = index => {
    assert.deepEqual(index.events.map(e => [e.source, e.register_url, e.free, e.price_min, e.currency, e.price_read]),
      [["developers.events", tickets, null, null, null, undefined], ["calendar", forum, true, null, null, undefined]]);
    assert.deepEqual(Object.keys(index.sources).filter(name => OFF.includes(name)), []);
    assert.deepEqual(index.refusals ?? {}, {});
  };
  check(allowedIndex(archived));
  for (const down of [true, false]) {
    const feed = e => ({ crawl: () => { if (down) throw new Error("offline"); return [e]; } });
    const sources = { eventbrite: blocked, ismsforum: blocked, "developers.events": feed(listing), calendar: feed(independent) };
    const args = { previous: archived, now, sources, directory: [], http, readPages: true };
    check(await build(args));
    check(await build({ ...args, only: ["calendar"], keepOthers: true }));
  }
  assert.deepEqual(asked.filter(url => !url.startsWith("https://a.test/")), []);
  assert.equal(archived.events[0].price_min, 3.56, "leave the original snapshot intact");
});

test("the published index contains no disabled source, ticket price or cached page from one", () => {
  const index = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url), "utf8"));
  const safe = allowedIndex(index);
  assert.deepEqual(Object.keys(index.sources), Object.keys(safe.sources));
  assert.deepEqual(index.refusals ?? {}, safe.refusals);
  assert.equal(index.count, safe.count);
  index.events.forEach((e, i) => assert.deepEqual(e, safe.events[i], e.id));
});

test("an unlisted event whose page is gone does not wait three days", async () => {
  const now = new Date("2027-01-10T08:00:00Z");
  const old = (id) => ({ ...normalize({ source: "luma", source_id: id, title: `Python ${id}`, url: `https://x.test/${id}`, start: "2027-02-01", city: "Madrid", trusted: true }), via: "a", last_seen: "2027-01-09" });
  const http = client({ interval: 0, tries: 1, fetchImpl: async (url) => url.endsWith("gone") ? status(404) : url.endsWith("off")
    ? new Response('<script type="application/ld+json">{"@type":"Event","eventStatus":"https://schema.org/EventCancelled"}</script>')
    : url.endsWith("down") ? status(503) : new Response("<html></html>") });
  const run = async (source) => (await build({ sources: { a: source }, directory: [], now, http, previous: { events: ["gone", "off", "down", "fine"].map(old) } })).events.map((e) => e.title).sort();
  assert.deepEqual(await run({ crawl: async () => [] }), ["Python down", "Python fine"]);
  assert.deepEqual(await run({ complete: true, crawl: async () => [] }), [], "a complete agenda says it all");
  for (const name of ["sarao", "developers.events", "confwatch", "eventos.wiki"]) assert.equal(SOURCES[name].complete, true, name);
  const party = { ...old("party"), title: "Spy Soirée for Python founders" };
  const kept = await build({ sources: { a: { crawl: async () => [] } }, directory: [], now, http, previous: { events: [party, old("fine")] } });
  assert.deepEqual(kept.events.map((e) => e.title), ["Python fine"], "today's rules also apply to what is kept");
});

test("what a run brought from a site stays until its day when the next run gets no answer there", async () => {
  const now = new Date("2027-01-30T08:00:00Z");
  const old = (host) => ({ ...normalize({ source: "luma", source_id: host, title: `Python en ${host}`, url: `https://${host}/python`, start: "2027-02-20", city: "Madrid", trusted: true }), via: "several", last_seen: "2027-01-02" });
  const http = client({ interval: 0, tries: 1, fetchImpl: async (url) => status(url.includes("refuses") ? 403 : url.includes("throttles") ? 429 : 404) });
  // One reader of several sites: it says that some of them failed.
  const several = { crawl: async (web) => {
    for (const host of ["refuses.test", "throttles.test", "answers.test"]) await web.text(`https://${host}/agenda`).catch(() => {});
    return { records: [{ source: "luma", source_id: "new", title: "Python hoy", url: "https://fine.test/1", start: "2027-02-01", city: "Madrid", trusted: true }], warning: "3 failed" };
  } };
  const index = await build({ sources: { several }, directory: [], now, http, previous: { events: ["refuses.test", "throttles.test", "answers.test"].map(old) } });
  assert.deepEqual(index.events.map((e) => e.title), ["Python hoy", "Python en refuses.test", "Python en throttles.test"]);
  assert.equal(findEvents(index, { query: "refuses" }, { now }).events[0].source_stale, true);
});

test("on a day when every site refuses, the published index loses nothing that is still ahead", async () => {
  const published = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url), "utf8"));
  const now = new Date(Date.parse(published.generated_at) + 86_400_000), today = now.toISOString().slice(0, 10);
  const http = client({ interval: 0, tries: 1, fetchImpl: async () => status(403) });
  const index = await build({ previous: published, now, http });
  // What the rules have just learnt to leave out goes, and two listings that turn out to be one keep both identifiers.
  const ahead = published.events.filter((e) => (e.end ?? e.start).slice(0, 10) >= today && SOURCES[e.via ?? e.source]?.keepsEvent?.(e) !== false && !offTopic(e.title));
  const kept = new Set(index.events.flatMap((e) => [e.id, ...(e.also_ids ?? [])]));
  assert.deepEqual(ahead.map((e) => e.id).filter((id) => !kept.has(id)), []);
  // A group outside the directory leaves with its last event.
  const active = new Set(ahead.map((e) => e.community_id)), groups = new Set(index.communities.map((c) => c.id));
  assert.deepEqual(published.communities.filter((c) => !groups.has(c.id) && (!c.source || c.source === "communitybuilders" || active.has(c.id))).map((c) => c.id), []);
});

test("a list that answers again after days does not lose what it shows by turns", async () => {
  const now = new Date("2027-01-10T08:00:00Z");
  const old = (id) => ({ ...normalize({ source: "a", source_id: id, title: `Python ${id}`, url: `https://${id}.test/x`, start: "2027-02-01", city: "Madrid", trusted: true }), via: "a", last_seen: "2027-01-02" });
  const http = client({ interval: 0, tries: 1, fetchImpl: async (url) => status(url.includes("gone") ? 404 : url.includes("down") ? 503 : 200) });
  const run = async (stale, day = now, events = ["gone", "down", "fine"].map(old)) => (await build({ sources: { a: { crawl: async () => [] } }, directory: [], now: day, http, previous: { sources: { a: { stale } }, events } })).events;
  const kept = await run(true);
  assert.deepEqual(kept.map((e) => [e.title, e.last_seen]).sort(), [["Python down", "2027-01-02"], ["Python fine", "2027-01-10"]]);
  assert.deepEqual((await run(undefined, new Date("2027-01-13T08:00:00Z"), kept)).map((e) => e.title).sort(), ["Python down", "Python fine"], "three more days");
  assert.deepEqual((await run(undefined, new Date("2027-01-14T08:00:00Z"), kept)).map((e) => e.title), ["Python down"]);
  assert.deepEqual((await run(undefined)).map((e) => e.title), ["Python down"], "without an outage the days of grace count as before");
  const page = '<h1>Python fine</h1><h2>Descripción</h2><p>Programa de Python con 3 sesiones formativas para equipos que empiezan, los días 1 y 15 de febrero de 2027 en Madrid.</p>';
  const program = { ...old("fine"), end: "2027-02-15", last_seen: "2027-01-09" };
  const { events } = await build({ sources: { a: { crawl: async () => [] } }, directory: [], now, http: client({ interval: 0, tries: 1, fetchImpl: async (url) => new Response(url.endsWith("robots.txt") ? "" : page) }), readPages: true, previous: { events: [program] } });
  assert.deepEqual(events, [], "a course that only its page reveals");
});
