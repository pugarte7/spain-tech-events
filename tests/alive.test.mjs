import { test } from "node:test";
import assert from "node:assert/strict";
import { LISTED, corrected, listedGroups, withLastMeeting } from "../lib/alive.mjs";
import { groupOf } from "../lib/sources/meetup.mjs";
import { crawl, GROUPS } from "../lib/sources/meetupextra.mjs";
import { findCommunities } from "../api/_discovery.js";

const page = (group, events = [], topics = []) => {
  const state = { ROOT_QUERY: { 'groupByUrlname:{"urlname":"x"}': group && { __ref: "Group:1" } }, ...(group && { "Group:1": { ...group, activeTopics: topics.map((_, i) => ({ __ref: `Topic:${i}` })) } }) };
  topics.forEach((name, i) => { state[`Topic:${i}`] = { name }; });
  events.forEach(([dateTime, status, of = "Group:1"], i) => { state[`Event:${i}`] = { id: String(i), dateTime, status, group: { __ref: of } }; });
  return `<script type="application/json" id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } })}</script>`;
};
const club = (id, over = {}) => ({ id, name: id, url: `https://www.meetup.com/${id}/`, source: "communitybuilders", socials: { meetup: `https://www.meetup.com/${id}/` },
  cities: ["Sevilla"], regions: ["AN"], city: "Sevilla", region: "AN", region_name: "Andalucía", topics: [], tags: [], ...over });
const today = "2026-12-28";

test("a group's page says when it last met, or that there is no such group", () => {
  const met = page({ name: "MadRust", city: "Madrid" }, [["2025-05-07T19:00:00+02:00", "PAST"], ["2026-09-15T18:00:00+02:00", "PAST"], ["2026-10-01T18:00:00+02:00", "CANCELLED"],
    ["2027-01-20T18:00:00+01:00", "ACTIVE"], ["2026-12-01T18:00:00+01:00", "PAST", "Group:2"]], ["Rust"]);
  assert.deepEqual(groupOf(met), { name: "MadRust", city: "Madrid", topics: ["Rust"], last: "2026-09-15" });
  assert.deepEqual(groupOf(page({ name: "Nuevo", city: "Vigo" })), { name: "Nuevo", city: "Vigo", topics: [] });
  assert.deepEqual(groupOf(page(null)), { gone: true });
});

test("each group keeps the latest day anyone saw it meet", () => {
  const event = (community_id, date) => ({ community_id, date, end: null });
  const { communities, gone } = withLastMeeting([club("a"), club("b"), club("c"), club("d")], { today, groups: { a: { last: "2026-11-05" }, b: { last: "2025-01-01" } },
    previous: [club("b", { last_event: "2026-03-03" }), club("c", { last_event: "2026-02-02" })], pastEvents: [event("c", "2026-12-20"), event("c", "2026-12-28"), event("d", "2027-01-05")] });
  assert.deepEqual(communities.map((c) => c.last_event), ["2026-11-05", "2026-03-03", "2026-12-20", undefined]);
  assert.deepEqual(gone, []);
});

test("a group that Meetup no longer has leaves, and stays out on the days it is not asked for", () => {
  const list = [club("dead"), club("moved", { socials: { meetup: "https://www.meetup.com/moved/", website: "https://moved.example/" } }), club("busy"),
    club("site", { url: "https://site.example/", socials: { website: "https://site.example/", meetup: "https://www.meetup.com/es-ES/Site/" } }), club("alive")];
  const groups = Object.fromEntries(["dead", "moved", "busy", "site"].map((slug) => [slug, { gone: true }])), events = [{ community_id: "busy" }];
  const first = withLastMeeting(list, { today, groups, events });
  assert.deepEqual(first.communities.map((c) => [c.id, c.url, Object.keys(c.socials)]), [["moved", "https://moved.example/", ["website"]], ["busy", "https://www.meetup.com/busy/", ["meetup"]],
    ["site", "https://site.example/", ["website"]], ["alive", "https://www.meetup.com/alive/", ["meetup"]]]);
  assert.deepEqual(withLastMeeting(list, { today, gone: first.gone, events }).communities, first.communities);
  assert.deepEqual(withLastMeeting(list, { today, gone: ["dead"], groups: { dead: { last: "2026-12-01" } } }).communities[0].last_event, "2026-12-01", "it came back");
});

test("active groups the directory lacks are listed between two events too", async () => {
  for (const slug of LISTED) assert.ok(GROUPS.includes(slug), `${slug} is read`);
  const groups = { madrust: { name: "MadRust", city: "Madrid", topics: ["Rust"], last: "2026-09-15" } };
  const [rust, ...others] = listedGroups([], groups);
  assert.deepEqual([others.length, rust.name, rust.url, rust.city, rust.region, rust.source], [0, "MadRust", "https://www.meetup.com/madrust/", "Madrid", "MD", "meetup"]);
  assert.match(rust.id, /^meetup-[a-f0-9]{12}$/);
  assert.deepEqual(listedGroups([], {}, [rust]), [rust], "a day it is not read");
  assert.deepEqual(listedGroups([club("MadRust")], groups), [], "the directory has it now");
  assert.deepEqual(listedGroups([], { madrust: { gone: true } }, [rust]), []);
  const { records, groups: read } = await crawl({ text: async () => page({ name: "MadRust", city: "Madrid" }, [["2026-09-15T18:00:00+02:00", "PAST"]]) }, new Date("2026-12-28"));
  assert.deepEqual([records.length, new Set(Object.values(read).map((g) => g.last))], [0, new Set(["2026-09-15"])]);
});

test("the directory's known mistakes are put right", () => {
  const fixed = corrected([club("geo", { url: "https://wiki.osgeo.org/wiki/Category:Geoinquietos_Sevilla" }), club("gdg", { url: "https://gdg.community.dev/gdg-valencia/" }), club("x")]);
  assert.deepEqual(fixed.map((c) => c.socials.meetup), ["https://www.meetup.com/gdgvalencia/", "https://www.meetup.com/x/"]);
});

test("a search of groups puts first the ones that are going", () => {
  const communities = [club("antiguo", { last_event: "2024-05-01" }), club("callado"), club("otoño", { last_event: "2026-10-01" }), club("ayer", { last_event: "2026-12-27" }), club("próximo")];
  const events = [{ id: "ab00000001", title: "Charla", date: "2027-02-01", start: "2027-02-01", community_id: "próximo", topics: [], keywords: [], source: "meetup", url: "https://example.com" }];
  const out = findCommunities({ generated_at: "2026-12-28T05:00:00Z", communities, events }, { city: "Sevilla" }, { now: new Date("2026-12-28T10:00:00Z") });
  assert.deepEqual(out.communities.map((c) => [c.name, c.last_event]), [["próximo", undefined], ["ayer", "2026-12-27"], ["otoño", "2026-10-01"], ["callado", undefined], ["antiguo", "2024-05-01"]]);
});
