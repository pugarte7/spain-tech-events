import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import server, { analytics, findCommunities, findEvents, handle, listFilters, reply } from "../api/mcp.js";

// 00:15 on 4 April in Spain. An event spanning local midnight is still on.
const env = { now: new Date("2027-04-03T22:15:00Z") };
const group = { id: "grupo-a", name: "GDG Madrid", region: "MD", city: "Madrid", tags: ["Kubernetes"],
  topics: ["cloud"], url: "https://group.example/", socials: { meetup: "https://www.meetup.com/group/" } };
const event = (id, date, details = {}) => ({ id: String(id).padStart(10, "0"), date, start: date,
  title: "Meetup", type: "meetup", topics: [], keywords: [], online: false, city: "Madrid", region: "MD",
  source: "meetup", url: "https://www.meetup.com/group/events/" + id, ...details });
const index = {
  generated_at: "2027-04-03T04:00:00Z",
  sources: { "meetup-groups": { events: 1, stale: true } },
  communities: [group, { ...group, id: "grupo-b", name: "Donostia JS", city: "Donostia", region: "PV", topics: ["web"],
    tags: ["javascript"] }],
  events: [
    event(1, "2027-04-03", { community_id: "grupo-b", end: "2027-04-03T22:10:00Z" }),
    event(2, "2027-04-03", { title: "Noche de IA", end: "2027-04-03T23:00:00Z", community_id: group.id,
      via: "meetup-groups", free: true }),
    event(3, "2027-04-05", { title: "Laboratorio", community_id: group.id, community: group.name,
      city: "Móstoles", description: "Python en Azure", free: false, price_min: 5.5, currency: "EUR", spots_left: 0 }),
    event(4, "2027-04-06", { title: "HackVLC", type: "hackathon", city: "València", region: "VC", online: true }),
    event(5, "2027-04-07", { title: "Python avanzado", type: "workshop", city: "San Sebastián", region: "PV",
      keywords: ["kubernetes"], topics: ["cloud"], free: true }),
  ],
};
const request = (name, args, id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const ids = (args, data = index) => findEvents(data, args, env).events.map((e) => Number(e.id));

test("an event's hours are the ones on its clock, even when its list gives UTC", () => {
  const index = { generated_at: "2027-04-03T04:00:00Z", events: [
    event(1, "2027-07-01", { region: "MD", start: "2027-07-01T17:00:00.000Z", end: "2027-07-01T19:30:00.000Z" }),
    event(2, "2027-12-01", { region: "CN", start: "2027-12-01T18:00:00Z" }),
    event(3, "2027-12-02", { region: "MD", start: "2027-12-02T19:00:00+01:00" })] };
  const [summer, canary, told] = findEvents(index, {}, env).events;
  assert.deepEqual([summer.start, summer.end], ["2027-07-01T19:00:00+02:00", "2027-07-01T21:30:00+02:00"]);
  assert.deepEqual([canary.start, told.start], ["2027-12-01T18:00:00+00:00", "2027-12-02T19:00:00+01:00"]);
});

test("an event links to one community and the community leads back to its agenda and sign-up", async () => {
  const groups = findCommunities(index, { query: "google developer group k8s", match: "all", region: "ES-MD" }, env);
  assert.equal(groups.total, 1);
  const [g] = groups.communities;
  assert.equal(g.web_url, "https://spaintechevents.com/?community=grupo-a");
  assert.deepEqual(g.socials, group.socials);
  assert.equal(g.upcoming_count, 2);
  assert.equal(g.next_event.id, index.events[1].id);
  const agenda = findEvents(index, { community_id: g.id }, env);
  assert.equal(agenda.total, g.upcoming_count);
  const [first] = agenda.events;
  assert.equal(first.community_url, g.web_url);
  assert.equal(first.web_url, g.next_event.web_url);
  assert.equal(first.source_stale, true);
  assert.equal(first.web_url, "https://spaintechevents.com/?event=0000000002");
  assert.deepEqual(ids({ id: first.id }), [2]);
  assert.equal(findCommunities(index, { id: first.community_id }, env).communities[0].name, g.name);
  const form = (await handle(index, request("event_registration", { id: first.id }), env)).result.structuredContent;
  assert.equal(form.event.web_url, first.web_url);
  assert.equal(form.register_url, first.url);
});

test("communities remain discoverable with no scheduled events and only public links", () => {
  const none = findCommunities(index, { has_events: "false", city: "San Sebastián", query: "JS", topic: "web" }, env);
  assert.deepEqual(none.communities.map((c) => [c.id, c.upcoming_count, c.next_event]), [["grupo-b", 0, null]]);
  const active = findCommunities(index, { has_events: "true" }, env);
  assert.deepEqual(active.communities.map((c) => c.id), [group.id]);
  assert.match(findCommunities({ events: [] }, {}, env).warning, /no community directory/);
  const filters = listFilters(index, env);
  assert.equal(filters.communities.total, 2);
  assert.equal(filters.communities.with_events, 1);
  assert.equal(filters.communities.cities["San Sebastián"], 1);
});

test("groups with several chapters are searchable in each city, by format and by public channel", () => {
  const data = { ...index, communities: [{ ...group, cities: ["Donostia", "San Sebastián", "Madrid"], regions: ["PV", "MD"],
    city: null, region: null, type: "tech-meetup", format: "hybrid", socials: { telegram: "https://t.me/group" } }] };
  const options = { region: "Euskadi", type: "meetup", network: "Telegram", city: "Donostia", format: "hybrid" };
  assert.equal(findCommunities(data, options, env).total, 1);
  assert.equal(findCommunities(data, { ...options, network: "discord" }, env).total, 0);
  assert.equal(findCommunities(data, { query: "Madrid", match: "all" }, env).total, 1);
  const { cities, regions, networks } = listFilters(data, env).communities;
  assert.deepEqual(cities, { "San Sebastián": 1, Madrid: 1 });
  assert.deepEqual(regions, { PV: 1, MD: 1 });
  assert.deepEqual(networks, { telegram: 1 });
});

test("counts, searches, registration and CFPs respect the Madrid day, exact end times and stale indexes", async () => {
  const filters = listFilters(index, env);
  assert.deepEqual([filters.today, filters.total, filters.stale], ["2027-04-04", 4, false]);
  assert.equal(filters.total, findEvents(index, {}, env).total);
  assert.deepEqual(ids({ to: "2027-04-04" }), [2]);
  assert.deepEqual(ids({ from: "2027-04-04", to: "2027-04-04" }), [2]);
  assert.deepEqual(ids({ from: "2027-04-03", to: "2027-04-03" }), [1, 2]);
  assert.deepEqual(ids({ from: "2027-04-05" }), [3, 4, 5]);
  const midnight = { events: [event(6, "2027-04-04", { end: "2027-04-04T22:00:00Z" }),
    event(7, "2027-04-04", { end: "2027-04-04T22:00:01Z" })] };
  assert.deepEqual(ids({ from: "2027-04-05" }, midnight), [7]);
  const ended = await handle(index, request("event_registration", { id: index.events[0].id }), env);
  assert.equal(ended.result.isError, true);
  const later = { now: new Date("2027-04-07T21:59:59Z") };
  assert.deepEqual([listFilters(index, later).total, listFilters(index, later).stale], [1, true]);
  assert.equal(findEvents(index, {}, { now: new Date("2027-04-07T22:00:00Z") }).total, 0);
});

test("calls for proposals need a link and known unexpired deadline, nearest first", () => {
  const calls = ["2027-04-15", "2027-04-04", "2027-04-03", null, "2027-02-29", "2027-04-03T22:14:00Z"];
  const data = { ...index, events: [
    ...calls.map((cfp_end, i) => event(i + 1, "2027-07-01", { cfp_end, cfp_url: "https://example.org/cfp/" + i })),
    event(7, "2027-07-01", { cfp_end: "2027-05-01" }),
    event(8, "2027-07-01", { cfp_url: "https://example.org/8", cfp_start: "2027-04-04T10:00:00Z", cfp_end: "2027-04-10" }),
    event(9, "2027-07-01", { cfp_url: "https://example.org/9", cfp_start: "2027-04-04", cfp_end: "2027-04-03T22:30:00Z" }),
  ] };
  assert.deepEqual(ids({ cfp: "open" }, data), [9, 2, 1]);
  assert.deepEqual(ids({ cfp: "upcoming" }, data), [8]);
  const statuses = findEvents(data, { cfp: "listed" }, env).events.map((e) => e.cfp_status);
  assert.deepEqual(statuses, ["open", "open", "closed", "unknown", "unknown", "closed", "upcoming", "open"]);
  assert.deepEqual(listFilters(data, env).cfp, { open: 3, upcoming: 1, closed: 2, unknown: 2 });
});

test("specific city, aliases, online locations, source, attendance and budget narrow a search", () => {
  assert.deepEqual(ids({ region: "Madrid" }), [2, 3]);
  assert.deepEqual(ids({ city: "Madrid" }), [2]);
  assert.deepEqual(ids({ region: "ES-PV" }), [5]);
  assert.deepEqual(ids({ region: "Donostia", city: "San Sebastián" }), [5]);
  assert.deepEqual(ids({ city: "Valencia" }), []);
  assert.deepEqual(ids({ online: "true", city: "Valencia" }), [4]);
  assert.deepEqual(ids({ online: "true", region: "MD" }), []);
  assert.deepEqual(ids({ online: "true", region: "España" }), [4]);
  assert.deepEqual(ids({ source: "meetup-groups" }), [2]);
  assert.deepEqual(ids({ free: "false", max_price: "5,5" }), [3]);
  assert.deepEqual(ids({ free: "false", max_price: "5" }), []);
  assert.deepEqual(ids({ open: "true" }), [2, 4, 5]);
});

test("open sign-ups omit restricted events and distinguish unknown and stale availability", async () => {
  const data = { ...index, directory: { stale: true }, events:
    ["invite_only", "not_open_yet", "members_only", "waitlist", "full", "open", null].map((registration, i) =>
      event(i + 1, "2027-05-01", { registration, last_seen: "2027-04-02" })) };
  assert.deepEqual(ids({ open: "true" }, data), [6, 7]);
  assert.deepEqual(ids({ registration: "open" }, data), [6]);
  assert.equal(listFilters(data, env).registration.unknown, 1);
  const full = { ...index, events: [event(1, "2027-05-01", { registration:"open", spots_left:0 })] };
  assert.deepEqual(ids({registration:"open"}, full), []);
  assert.equal(listFilters(full, env).registration.full, 1);
  assert.equal(findEvents(full, {registration:"full"}, env).events[0].registration, "full");
  const details = (await handle(data, request("event_registration", { id: data.events[0].id }), env)).result.structuredContent;
  assert.match(details.how, /invitation/);
  assert.equal(details.event.source_stale, true);
  assert.equal(findCommunities(data, {}, env).stale, true);
});

test("whole words and synonyms include the type, community and tags. Names outrank incidental mentions", () => {
  assert.deepEqual(ids({ query: "python" }), [5, 3]);
  assert.deepEqual(ids({ query: "k8s Python", match: "all" }), [5]);
  assert.deepEqual(ids({ query: "k8s Python", match: "any" }), [5, 3]);
  assert.deepEqual(ids({ query: "hackatones" }), [4]);
  assert.deepEqual(ids({ query: "GDG" }), [3]);
  const ted = { ...index, events: [event(6, "2027-06-01", { title: "TEDxGranVia", type: "tedx" })] };
  assert.deepEqual(ids({ type: "tedx" }, ted), [6]);
  assert.deepEqual(ids({ query: "TED x" }, ted), [6]);
  assert.deepEqual(ids({ query: "IA" }, ted), []);
  const first = findEvents(index, { query: "python", limit: "1" }, env);
  assert.equal(first.next_offset, 1);
  const second = findEvents(index, { query: "python", limit: "1", offset: first.next_offset }, env);
  assert.equal(second.events[0].id, index.events[2].id);
  assert.equal(second.next_offset, undefined);
  // Whoever pages through everything is told where the file is.
  assert.equal(second.whole_index, undefined);
  assert.match(findEvents(index, { offset: 200 }, env).whole_index, /\/api\/v1\/events\.json/);
});

test("suggestions relax a named filter, retaining dates, excluded ids, cost and requested subject", () => {
  const args = { query: "python", region: "Cataluña", free: true };
  const { no_match, total } = findEvents(index, args, env);
  assert.equal(total, 0);
  assert.equal(no_match.relaxed_filter, "region");
  assert.deepEqual(no_match.suggestions.map((e) => Number(e.id)), [5]);
  assert.equal(findEvents(index, { ...args, exclude: [index.events[4].id] }, env).no_match.suggestions, undefined);
  assert.equal(findEvents(index, { ...args, to: "2027-04-06" }, env).no_match.suggestions, undefined);
});

test("invalid dates, flags and paging produce actionable tool errors on both tools", async () => {
  for (const [args, field] of [[{ from: "2027-02-29" }, "from"], [{ new_since: "2027-11-31" }, "new_since"],
    [{ from: "2027-04-30", to: "2027-04-01" }, "to"], [{ cfp: "yes" }, "cfp"], [{ max_price: "-1" }, "max_price"],
    [{ open: "sure" }, "open"], [{ exclude: "all" }, "exclude"], [{ id: "abc" }, "id"], [{ query: "a".repeat(257) }, "query"]]) {
    const { result } = await handle(index, request("find_events", args), env);
    assert.equal(result.isError, true);
    assert.ok(result.content[0].text.includes(field));
  }
  for (const args of [{ limit: "0" }, { offset: "-1" }, { match: "none" }, { has_events: "maybe" }])
    assert.equal((await handle(index, request("find_communities", args), env)).result.isError, true);
});

test("both MCP handshakes identify the server with the same small inline ticket", async () => {
  const call = async (method, params) => (await handle(index, { jsonrpc: "2.0", id: 1, method, params }, env)).result;
  const { serverInfo } = await call("initialize", { protocolVersion: "2025-11-25" });
  const discovery = await call("server/discover", { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } });
  assert.deepEqual(discovery._meta["io.modelcontextprotocol/serverInfo"], serverInfo);
  const png = readFileSync("web/icon-128.png");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [128, 128]);
  assert.ok(png.length < 10_000 && JSON.stringify(serverInfo).length < 16_000);
  assert.deepEqual(serverInfo.icons, [
    { src: "data:image/png;base64," + png.toString("base64"), mimeType: "image/png", sizes: ["128x128"] },
  ]);
});

test("modern MCP discovery returns structured results and redacts private context in analytics", async () => {
  const version = "2026-07-28";
  const msg = request("find_communities", { query: "GDG", context: "Help someone@example.com find GDG" });
  msg.params._meta = { "io.modelcontextprotocol/protocolVersion": version };
  const headers = { "mcp-protocol-version": version, "mcp-method": msg.method, "mcp-name": msg.params.name };
  const [status, response] = await reply(index, headers, msg, env);
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(response.result.content[0].text), response.result.structuredContent);
  assert.equal(response.result.structuredContent.communities[0].id, group.id);
  const [metric] = analytics(headers, msg, response, Date.now());
  assert.equal(metric.properties.result_count, 1);
  assert.doesNotMatch(JSON.stringify(metric), /someone@example/);
});

test("the HTTP endpoint connects without data, retries an unavailable index and shares one download", async (t) => {
  const attempts = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    attempts.push(String(url));
    if (attempts.length === 1) return new Response(null, { status: 503 });
    return Response.json(index);
  });
  const post = (body) => server.fetch(new Request("https://test.example/mcp", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  const start = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } });
  assert.equal(start.status, 200);
  assert.ok(start.headers.get("Mcp-Session-Id"));
  const listed = await post({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.ok((await listed.json()).result.tools.some((tool) => tool.name === "find_communities"));
  assert.equal(attempts.length, 0);
  const unavailable = await (await post(request("find_events", {}))).json();
  assert.equal(unavailable.result.isError, true);
  assert.match(unavailable.result.content[0].text, /temporarily unavailable/);
  const responses = await Promise.all([post(request("find_communities", { id: group.id })), post(request("list_filters", {}))]);
  assert.equal((await responses[0].json()).result.structuredContent.total, 1);
  assert.equal((await responses[1].json()).result.structuredContent.communities.total, 2);
  assert.deepEqual(attempts, Array(2).fill("https://test.example/api/v1/events.json"));
});

test("the stdio process reads local JSON, recovers from malformed messages and answers both search tools", () => {
  const input = ["{", request("find_events", { limit: "1" }), request("find_communities", { limit: "1" }, 2)]
    .map((item) => typeof item === "string" ? item : JSON.stringify(item)).join("\n") + "\n";
  const stdout = execFileSync(process.execPath, ["scripts/mcp-stdio.mjs"], {
    cwd: new URL("../", import.meta.url), input, encoding: "utf8",
  });
  const [broken, events, groups] = stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(broken.error.code, -32700);
  assert.ok(Array.isArray(events.result.structuredContent.events));
  assert.ok(Array.isArray(groups.result.structuredContent.communities));
});

test("the public index round-trips through the advertised filters and community links", () => {
  const data = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url), "utf8"));
  assert.equal(data.count, data.events.length);
  assert.equal(new Set(data.events.map((e) => e.id)).size, data.count);
  for (const e of data.events) {
    for (const url of [e.url,e.register_url,e.cfp_url].filter(Boolean)) assert.match(url, /^https?:\/\//i);
  }
  const asOf = { now: new Date(data.generated_at) };
  const filters = listFilters(data, asOf);
  const dates = (args) => findEvents(data, { ...args, series: "all" }, asOf).total;
  assert.equal(filters.total, dates({}));
  const grouped = findEvents(data, {view:"summary"}, asOf);
  assert.equal(grouped.total, filters.distinct_series);
  assert.equal(grouped.total_occurrences,filters.total);
  for (const [province,n] of Object.entries(filters.provinces))
    assert.equal(dates({province}),n,province);
  for (const [province,n] of Object.entries(filters.communities.provinces))
    assert.equal(findCommunities(data,{province},asOf).total,n,province);
  assert.equal(filters.cfp.open, dates({ cfp: "open" }));
  for (const [field, values] of [["region", filters.regions], ["city", filters.cities], ["type", filters.types], ["topic", filters.topics]]) {
    for (const [name, count] of Object.entries(values))
      assert.equal(dates({ [field]: name }), count.events ?? count, field + " " + name);
  }
  const seen = new Set();
  let offset = 0;
  while (offset != null) {
    const page = findCommunities(data, { limit: 50, offset }, asOf);
    for (const c of page.communities) {
      seen.add(c.id);
      if (!c.upcoming_count) continue;
      const agenda = findEvents(data, { community_id: c.id }, asOf);
      assert.equal(agenda.total_occurrences ?? agenda.total, c.upcoming_count, c.name);
      assert.equal(agenda.events[0].id, c.next_event.id, c.name);
    }
    offset = page.next_offset;
  }
  assert.equal(seen.size, filters.communities.total);
  for (const e of data.events) if (e.community_id) assert.ok(seen.has(e.community_id), e.title);
});
