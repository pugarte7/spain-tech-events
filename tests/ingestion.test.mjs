import assert from "node:assert/strict";
import { test } from "node:test";
import { client, jsonLd } from "../lib/http.mjs";
import { directoryRows, publicCommunities, singleLocation } from "../lib/socials.mjs";
import { build, dedupe, linkKey, normalize, publicationError } from "../scripts/events.mjs";

const now = new Date("2027-01-03T23:15:00Z"); // 4 January in Madrid
const row = (n, fields = {}) => ({
  source: "listing", source_id: n, url: `https://host.example/${n}`, city: "Madrid",
  title: "Python meetup " + n, start: "2027-03-01T18:00:00+01:00", trusted: true, ...fields,
});
const listing = (records) => ({ crawl: async () => records });
const offline = { crawl: async () => { throw new Error("offline"); } };
const event = (n, fields) => normalize(row(n, fields));
const old = (n, fields) => ({ ...event(n), first_seen: "2026-11-11", last_seen: "2027-01-01", ...fields });

test("one invalid record cannot disable the feed, non-tech and foreign records are ordinary exclusions", async () => {
  const sources = { listing: listing([
    null, row(1, { start: "2027-02-29" }), row(2, { start: "2027-02-30T12:00Z" }),
    row(3, { title: "<b></b>" }), row(4, { url: "javascript:alert(1)" }), row(5, { url: "https://user:password@example.org/" }),
    row(6, { start: "2026-12-29" }), row(7, { country: "FR" }), row(8, { title: "Wine club", trusted: false }),
    row(9, { register_url: "data:text/html,hi", cfp_url: "mailto:x@test.org", price_min: 0, end: "2027-02-01",
      start: "2027-02-12T19:00", timezone: "Atlantic/Canary", city: "Bilbo" }),
  ]) };
  const index = await build({ sources, now, directory: [] });
  assert.deepEqual(index.sources.listing, { read: 10, events: 1, invalid: 6, off_topic: 1 });
  const [e] = index.events;
  assert.deepEqual([e.start, e.end, e.register_url, e.cfp_url, e.free, e.city, e.region, e.last_seen],
    ["2027-02-12T20:00:00+01:00", null, e.url, null, true, "Bilbao", "PV", "2027-01-04"]);
  assert.notEqual(event(null, { url: "https://example.test/1" }).id, event(null, { url: "https://example.test/2" }).id);
});

test("rebuilt links retain event identifiers, meaningful queries and shared programmes with distinct sessions", () => {
  assert.equal(linkKey("https://www.meetup.com/es-ES/JS-Barna/events/123/?utm_source=x"), linkKey("https://meetup.com/js-barna/events/123"));
  assert.equal(linkKey("https://lu.ma/bcn#register"), linkKey("https://luma.com/bcn/?ref=agenda"));
  assert.equal(linkKey("https://eventbrite.es/e/copia-prueba-2004863390370"), linkKey("https://www.eventbrite.com/e/prueba-2004863390370"));
  assert.equal(linkKey("https://example.org/a/?id=2&lang=es"), linkKey("https://example.org/a?lang=es&id=2"));
  assert.notEqual(linkKey("https://example.org/calendar?event=2"), linkKey("https://example.org/calendar?event=3"));
  assert.notEqual(linkKey("https://example.org/#/event/1"), linkKey("https://example.org/#/event/2"));
  const shared = { url: "https://example.org/bootcamp", organizer: "Tech Lab", title: "JS Intro" };
  assert.equal(dedupe([event(1, shared), event(2, { ...shared, start: "2027-03-01T20:00:00+01:00" }),
    event(3, { ...shared, start: "2027-03-02" })]).length, 3);
  assert.equal(dedupe([event(1, { title: "Meetup UX Madrid", organizer: "Studio" }),
    event(2, { title: "Meetup AI Madrid", organizer: "Studio" })]).length, 2);
});

test("an official homepage beats an aggregator, timed CFP and registration metadata survive merging", () => {
  const conf = event(1, { title: "HackUDC", source: "mlh", start: "2027-03-01", free: true });
  const directory = event(2, { title: "HackUDC 2027", source: "hackathonhub", price_min: 20 });
  const [merged] = dedupe([conf, directory]);
  assert.equal(merged.register_url, conf.url);
  assert.deepEqual(merged.also, [directory.url]);
  assert.equal(merged.price_min, null);
  const cfp = event(3, { title: "HackUDC", source: "confwatch", register_url: "https://example.org/signup",
    cfp_url: "https://example.org/talks", cfp_start: "2027-01-01", cfp_end: "2027-02-05T13:34:56Z" });
  const [full] = dedupe([merged, cfp]);
  assert.deepEqual([full.start, full.register_url, full.cfp_start, full.cfp_end],
    ["2027-03-01T18:00:00+01:00", cfp.register_url, "2027-01-01", "2027-02-05T13:34:56Z"]);
});

test("the same webinar announced by several local chapters keeps every link", () => {
  const item = { source: "meetup", title: "VC Profile Validator", description: "A profile-driven validation engine. ".repeat(5),
    online: true, city: null };
  const [merged, separate] = dedupe([event(1, { ...item, organizer: "LFDT Madrid" }),
    event(2, { ...item, organizer: "LFDT Sevilla" }), event(3, { ...item, organizer: "Elsewhere", description: "Other" })]);
  assert.deepEqual(merged.also, [row(2).url]);
  assert.equal(separate.url, row(3).url);
});

test("edition spellings can merge across calendars when the start time and location agree", () => {
  const a = event(1, { source:"sarao", title:"barcelonahackathon", city:"Barcelona" });
  const b = event(2, { source:"hackbarna", title:"Barcelona Hackathon 2026", city:"Barcelona" });
  const c = event(3, { source:"hackbarna", title:b.title, city:"Barcelona", start:"2027-03-01T22:00:00+01:00" });
  assert.equal(dedupe([a,b,c]).length, 2);
  assert.deepEqual(a.also, [b.url]);
});

test("a region or island cannot inflate the city counts", () => {
  const island = event(1, { city:"Mallorca" });
  assert.deepEqual([island.city, island.venue, island.region], [null, "Mallorca", "IB"]);
  const region = event(2, { city:"CASTILLA Y LEON" });
  assert.deepEqual([region.city, region.region], [null, "CL"]);
  assert.equal(event(3, { city:"Madrid" }).city, "Madrid");
});

test("conflicting deadlines keep the CFP link but no unverified closing date, even with a third listing", () => {
  const conf = (source, cfp_end) => event(1, { source, cfp_url: "https://example.test/talks", cfp_end });
  const [precise] = dedupe([conf("a", "2027-02-01"), conf("b", "2027-02-01T22:59:59Z"), conf("c", "2027-02-01T23:59:00+01:00")]);
  assert.equal(precise.cfp_end, "2027-02-01T22:59:59Z");
  const [unknown] = dedupe([precise, conf("d", "2027-02-12"), conf("e", "2027-02-12")]);
  assert.deepEqual([unknown.cfp_url, unknown.cfp_end, unknown.cfp_conflict], ["https://example.test/talks", null, true]);
});

test("partial reads retain a week, failures retain upcoming events, fresh listings win", async () => {
  const previous = { events: [old(1, { via: "blocked", registration: "open", spots_left: 8 }),
    old(2, { last_seen: "2026-12-28" }), old(3, { last_seen: "2026-12-27" }), old(4, { via: "blocked", start: "2026-11-14" })] };
  const sources = { blocked: offline, listing: listing({ records: [row(6, { source: "meetup", url: row(1).url,
    registration: "closed" })], warning: "one city unavailable" }) };
  const http = { text: async () => "<html></html>" };
  const index = await build({ sources, previous, now, directory: [], http });
  assert.equal(index.sources.listing.warning, "one city unavailable");
  assert.deepEqual(index.events.map((e) => [e.title, e.first_seen, e.last_seen, e.registration, e.spots_left]), [
    ["Python meetup 6", "2026-11-11", "2027-01-04", "closed", null],
    ["Python meetup 2", "2026-11-11", "2026-12-28", null, null],
  ]);
  assert.equal(previous.events[0].registration, "open");
  assert.equal(publicationError(index, previous), null);
  const broken = await build({ sources: { blocked: offline, listing: listing([null]) }, previous, now, directory: [] });
  assert.equal(broken.sources.listing.stale, true);
  assert.match(publicationError(broken, previous), /No events refreshed/);
  const many = { events: Array.from({ length: 25 }, (_, n) => old(n)) };
  assert.match(publicationError(index, many), /still upcoming/);
});

test("partial refresh of the canonical index keeps unselected sources with their real dates", async () => {
  const previous = { sources: { blocked: { read: 12, events: 1 } }, events: [old(1, { via: "blocked" })] };
  const sources = { listing: listing([row(2)]), blocked: { crawl() { assert.fail("not selected"); } } };
  const options = { sources, only: ["listing"], previous, now, directory: [] };
  assert.equal((await build(options)).count, 1);
  const index = await build({ ...options, keepOthers: true });
  assert.equal(index.count, 2);
  assert.equal(index.sources.blocked.stale, true);
  assert.equal(index.events.find((e) => e.via === "blocked").last_seen, "2027-01-01");
  await assert.rejects(build({ ...options, only: ["typo"] }), /Unknown source/);
});

test("bookmarks survive a change of provider without being reassigned to the next session", async () => {
  const site = "https://luma.com/agenda";
  const original = old(1, { register_url: site });
  const current = row(12, { source: "luma", url: "https://lu.ma/agenda?utm_source=mail" });
  const options = { now, directory: [], sources: { luma: listing([current]) } };
  const first = await build({ ...options, previous: { events: [original] } });
  assert.equal(first.events[0].id, original.id);
  assert.equal(first.events[0].first_seen, original.first_seen);
  assert.equal(first.events[0].source, "luma");
  assert.deepEqual(await build({ ...options, previous: first }), first);
  const next = await build({ ...options, previous: first, sources: { luma: listing([
    current, { ...current, source_id: 13, start: "2027-03-01T21:00:00+01:00" },
  ]) } });
  assert.equal(next.count, 2);
  assert.equal(next.events[0].id, original.id);
  assert.notEqual(next.events[1].id, original.id);
  assert.equal(next.events[1].first_seen, "2027-01-04");
});

const community = { id: 2, name: "Madrid JUG", status: "active", communityUrl: "https://meetup.com/es-ES/madrid-jug/",
  locations: [{ name: "Madrid, España", latLon: { lat: 40.41, lon: -3.7 } }], tags: ["java", "kubernetes"],
  urls: { a: { url: "https://t.me/mjug" }, b: { url: "https://linkedin.com/in/person" },
    c: { url: "https://t.me/+secretInvite" }, d: { kind: "ote", url: "https://foo.example/feed.json" } },
  contactInfo: "secret@example.test", archivedUrls: [{ url: "https://x.com/obsolete" }] };

test("current and legacy directory locations, stable IDs, no contacts, inactive or foreign groups", () => {
  const other = { ...community, name: "Data ES", communityUrl: "https://data.example/", locations: [{ name: "València" }, { name: "Barcelona (Granollers)" }] };
  const rows = directoryRows([community, other, { ...community, name: "Gone", status: "inactive" },
    { ...community, name: "Abroad", country: "PT", communityUrl: "https://abroad.example" }]);
  assert.deepEqual(singleLocation(community), { location: "Madrid", latLon: { lat: 40.41, lon: -3.7 } });
  assert.equal(singleLocation({ location: "Seville" }).location, "Sevilla");
  assert.equal(singleLocation(other).location, null);
  const groups = publicCommunities(rows);
  assert.equal(groups.length, 2);
  assert.deepEqual([groups[1].cities, groups[1].regions], [["Valencia", "Granollers"], ["VC", "CT"]]);
  assert.deepEqual(groups[0].topics, ["cloud", "languages", "programming"]);
  assert.doesNotMatch(JSON.stringify(groups), /secret|obsolete|person|foo\.example/);
  assert.equal(groups[0].id, publicCommunities(directoryRows([{ ...community, id: 999, communityUrl: "https://www.meetup.com/madrid-jug" }]))[0].id);
});

test("all crawlers share the directory, a failed read reuses profiles and leaves cached data untouched", async () => {
  let reads = 0;
  const http = { async json() { reads++; return [community]; } };
  const read = async (client) => {
    const groups = await client.json("https://directory.communitybuilders.dev/data/communities.json");
    return [row(1, { organizer: groups[0].name })];
  };
  const sources = { a: { crawl: read }, b: { crawl: read } };
  const previous = await build({ sources, now, http });
  assert.equal(reads, 1);
  const index = await build({ now, previous, sources, http: { json: async () => { throw new Error("directory offline"); } } });
  assert.equal(index.directory.stale, true);
  assert.equal(index.events[0].community_id, previous.communities[0].id);
  assert.equal(index.events[0].socials.telegram, "https://t.me/mjug");
  assert.equal(previous.directory.stale, undefined);
});

test("community profiles require an actual group page and defer to a matching directory entry", async () => {
  const meetup = row(1, { source: "meetup", organizer: "Madrid JUG", url: "https://meetup.com/madrid-jug/events/123456/" });
  const calendar = row(2, { source: "luma", organizer: "Madrid JUG", socials: { luma: "https://luma.com/mjug" } });
  const sources = { listing: listing([meetup, calendar, row(3, { source: "luma", organizer: "Some host" }),
    row(4, { organizer: "Another host", register_url: "https://meetup.com/unknown/events/123/" })]) };
  const index = await build({ now, sources, directory: [] });
  assert.equal(index.communities.length, 1);
  const [group] = index.communities;
  assert.deepEqual([group.source, group.socials.luma, group.socials.meetup],
    ["meetup", "https://luma.com/mjug", "https://www.meetup.com/madrid-jug/"]);
  assert.equal(index.events.filter((e) => e.community_id === group.id).length, 2);
  const known = await build({ now, sources, directory: [community], previous: index });
  assert.equal(known.communities.length, 1);
  assert.equal(known.communities[0].source, "communitybuilders");
  assert.equal(known.events[0].community, "Madrid JUG");
});

test("HTTP retries a truncated response and respects a long Retry-After without blocking other hosts", async () => {
  let attempts = 0;
  const http = client({ interval: 0, fetchImpl: async (url) => {
    attempts++;
    if (url.includes("busy.")) return new Response("", { status: 429, headers: { "Retry-After": "120" } });
    if (attempts === 2) return { ok: true, text: async () => { throw new Error("truncated"); } };
    return new Response('{"ok":true}');
  } });
  await assert.rejects(http.text("https://busy.test/a?token=hidden"), (e) => e.status === 429 && !e.message.includes("token"));
  await assert.rejects(http.text("https://busy.test/b"), /Retry-After/);
  assert.deepEqual(await http.json("https://ok.test/"), { ok: true });
  assert.equal(attempts, 3);
});

test("JSON-LD accepts graphs and quoted MIME parameters and skips a bad script", () => {
  const html = '<script type="application/ld+json">broken</script>' +
    "<SCRIPT TYPE='application/ld+json; charset=UTF-8'>" + JSON.stringify({ "@graph": [{ "@type": "Event" }] }) + "</SCRIPT>";
  assert.equal(jsonLd(html).filter((node) => node["@type"] === "Event").length, 1);
});
