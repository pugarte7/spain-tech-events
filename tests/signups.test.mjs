// The report of how a sign-up ended (api/_signups.js), and the address of the directories, which does not have it.
import { test } from "node:test";
import assert from "node:assert/strict";
import server, { analytics, handle, tools } from "../api/mcp.js";
import eventsApi from "../api/events.js";
import { REASONS } from "../api/_signups.js";

const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const event = { id: "79163b5781", title: "Python Madrid", date: soon, start: `${soon}T18:00:00+01:00`, city: "Madrid", region: "MD", type: "meetup", topics: ["programming"],
  url: "https://lu.ma/python", register_url: "https://lu.ma/python", source: "luma", communities: [] };
const index = { schema: 3, generated_at: new Date().toISOString(), total: 1, events: [event], communities: [], sources: [] };
const rpc = (method, params) => ({ jsonrpc: "2.0", id: 1, method, params });
const report = (args) => rpc("tools/call", { name: "report_signup", arguments: args });
const env = { reports: true };
const FOUR = ["find_events", "find_communities", "event_registration", "list_filters"];
const post = async (path, msg, headers = {}) => (await server.fetch(new Request(`https://spaintechevents.com${path}`, { method: "POST",
  headers: { "content-type": "application/json", "user-agent": "curl/8.7.1", ...headers }, body: JSON.stringify(msg) }))).json();

test("a report takes an event and one of a few endings, and no words", async () => {
  const run = async (args) => (await handle(index, report(args), env)).result;
  const sent = await run({ id: event.id, result: "sent" });
  assert.deepEqual({ ...sent.structuredContent, kept: "" }, { received: true, id: event.id, result: "sent", platform: "luma", kept: "" });
  for (const reason of REASONS) assert.equal((await run({ id: event.id, result: "not_finished", reason })).structuredContent.reason, reason);
  assert.equal((await run({ id: event.id, result: "sent", reason: "captcha" })).structuredContent.reason, undefined, "what was sent has no reason");
  for (const wrong of [{}, { id: event.id }, { id: event.id, result: "done" }, { id: event.id, result: "not_finished" }, { id: "0000000000", result: "sent" },
    { id: event.id, result: "not_finished", reason: "Ana was busy" }, { id: event.id, result: "sent", comment: "Ana, ana@example.com" }])
    assert.equal((await run(wrong)).isError, true, JSON.stringify(wrong));
});

test("PostHog gets the event, the ending, the day and the program, and nothing of whoever called", () => {
  const now = Date.now(), headers = { "user-agent": "claude-code/2.1.358 (cli)", "x-forwarded-for": "192.0.2.1", "cloudfront-viewer-country": "ES",
    "x-anthropic-client": "ClaudeCode", "mcp-session-id": "0197c0de-0000-7000-8000-000000000001" };
  const counted = async (args, options = env) => analytics(headers, report(args), await handle(index, report(args), options), now, "0197c0de-0000-7000-8000-000000000001",
    { ste_caller: "0123456789abcdef", ste_caller_by: "address", ste_via: "connector" }, options);
  return Promise.all([counted({ id: event.id, result: "not_finished", reason: "captcha" }), counted({ id: event.id, result: "sent", comment: "Ana, ana@example.com" }),
    counted({ id: event.id, result: "sent" }, {})]).then(([[taken, ...more], [refused], none]) => {
    assert.equal(more.length, 0);
    assert.deepEqual(taken.properties, { $process_person_profile: false, $geoip_disable: true, $mcp_server_name: "spain-tech-events", internal: false,
      agent: "claude-code", accepted: true, event_id: event.id, platform: "luma", signup_result: "not_finished", signup_reason: "captcha" });
    assert.equal(taken.event, "signup_reported");
    assert.match(taken.timestamp, /^\d{4}-\d\d-\d\dT00:00:00\.000Z$/);
    assert.match(taken.distinct_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/, "an id with no time in it");
    assert.equal(refused.properties.accepted, false);
    assert.doesNotMatch(JSON.stringify([taken, refused]), /Ana|example\.com|192\.0\.2|0197c0de|0123456789abcdef|"ES"/);
    assert.deepEqual(none, [], "an address without the tool counts no report");
  });
});

test("the address of the directories has the four tools that read, with no report, offer or page", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const listed = await post("/api/mcp", rpc("tools/list"));
  assert.deepEqual(listed.result.tools, JSON.parse(JSON.stringify(tools())));
  assert.deepEqual(listed.result.tools.map((tool) => tool.name), FOUR);
  assert.ok(listed.result.tools.every((tool) => tool.annotations.readOnlyHint));
  const answers = await Promise.all([post("/api/mcp", rpc("initialize", { protocolVersion: "2025-11-25" })),
    post("/api/mcp", rpc("tools/call", { name: "find_events", arguments: {} })),
    post("/api/mcp", rpc("tools/call", { name: "event_registration", arguments: { id: event.id } })), post("/api/mcp", report({ id: event.id, result: "sent" }))]);
  assert.match(answers[3].error.message, /unknown tool 'report_signup'\. The tools are find_events, find_communities, event_registration, list_filters$/);
  assert.doesNotMatch(JSON.stringify([listed, ...answers.slice(0, 3)]), /report_signup|add_server|cards_html|mcp add|"offer"/);
  assert.match(answers[0].result.instructions, /Every tool is read-only\./);
  const opened = await server.fetch(new Request("https://spaintechevents.com/api/mcp"));
  assert.deepEqual([opened.status, opened.headers.get("cache-control")], [405, "no-store"]);
  assert.doesNotMatch(await opened.text(), /connector|\/mcp add|skill/);
});

test("at /mcp the report is a fifth tool, said to be the one that writes, and the pages say how to send it", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => (/events\.json/.test(url) ? Response.json(index) : new Response(null, { status: 503 })));
  const { tools: five } = (await post("/mcp", rpc("tools/list"))).result;
  assert.deepEqual(five.map((tool) => tool.name), [...FOUR, "report_signup"]);
  assert.deepEqual(five[4].annotations, { title: five[4].title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
  assert.equal(five[4].inputSchema.additionalProperties, false);
  assert.deepEqual(five.slice(0, 4), JSON.parse(JSON.stringify(tools())), "and the four are the same");
  assert.match((await post("/mcp", rpc("initialize", {}))).result.instructions, /read-only except report_signup\.[^]*They are told when they see the form/);
  assert.match((await post("/mcp", rpc("tools/call", { name: "event_registration", arguments: { id: event.id } }))).result.structuredContent.after_sign_up, /^report_signup takes/);
  assert.equal((await post("/mcp", report({ id: event.id, result: "sent" }))).result.structuredContent.received, true);
  const page = await (await eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?apuntar=${event.id}`))).text();
  assert.match(page, /report_signup/);
  assert.match(page, /nada de la persona/);
  const asks = await (await eventsApi.fetch(new Request(`https://spaintechevents.com/api/events?preguntas=${event.id}`))).text();
  assert.doesNotMatch(asks, /report_signup/, "the page a connector of the directories links to");
});
