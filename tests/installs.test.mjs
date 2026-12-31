// The code of a copied link: how it is made (web/code.js), what is counted of it (api/_installs.js) and where it goes on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { codeIn, goingOn, installDay } from "../api/_installs.js";
import mcp from "../api/mcp.js";
import events from "../api/events.js";
import { carryOver } from "../scripts/caller-keys.mjs";
import { newCode, ownAddress } from "../web/code.js";

const DAY = 86_400_000, monday = Date.parse("2026-12-28T09:00:00Z"), SITE = "https://spaintechevents.com";
const index = JSON.parse(readFileSync("data/events.json", "utf8"));
const read = (code, now) => codeIn(new URLSearchParams({ c: code }), now);
const keysAt = (now) => carryOver({}, now), site = { server: "spain-tech-events", internal: false };

test("a code says the day it was made, in Spain, and no two are alike", () => {
  for (const [now, day] of [["2026-12-28T09:00:00Z", 0], ["2026-12-28T23:30:00Z", 1], ["2027-06-30T21:59:00Z", 184], ["2029-12-31T12:00:00Z", 1099]]) {
    const code = newCode(Date.parse(now));
    assert.match(code, /^[23456789abcdefghjkmnpqrstuvwxyz]{11}$/);
    assert.equal(read(code, monday + (day + 5) * DAY).age, 5, now);
  }
  assert.equal(new Set(Array.from({ length: 5000 }, () => newCode())).size, 5000);
  const seen = new Set(Array.from({ length: 400 }, () => newCode().slice(3)).join(""));
  assert.equal(seen.size, 31, "every letter comes out");
});

test("a browser that asks not to be tracked copies the plain address", (t) => {
  const at = (navigator) => { t.mock.getter(globalThis, "navigator", () => navigator); return ownAddress(`${SITE}/mcp`); };
  assert.match(at({}), /^https:\/\/spaintechevents\.com\/mcp\?c=[2-9a-z]{11}$/);
  assert.equal(at({ globalPrivacyControl: true }), `${SITE}/mcp`);
  assert.equal(at({ doNotTrack: "1" }), `${SITE}/mcp`);
});

test("what is not a code counts for nothing, and a code stops counting after thirteen months", () => {
  for (const wrong of ["", "abc", "222abcdefg", "222abcdefghj", "222ABCDEFGH", "222abcdefg0", "222abcdefg!", "../../etc/x"]) assert.equal(read(wrong, monday), null, wrong);
  assert.equal(codeIn(new URLSearchParams(), monday), null);
  assert.equal(read(newCode(monday + 3 * DAY), monday), null, "a day that has not come");
  const code = newCode(monday);
  assert.equal(goingOn(read(code, monday + 395 * DAY)), code);
  const old = read(code, monday + 396 * DAY);
  assert.deepEqual([old.counts, goingOn(old)], [false, undefined]);
  assert.equal(installDay(old, site, { now: monday + 396 * DAY, keys: keysAt(monday + 396 * DAY) }), null);
});

test("a link in use says its age in four steps, once a day, and cannot be followed from one week to the next", () => {
  const code = newCode(monday), used = (days, keys = keysAt(monday + days * DAY), who = site) => {
    const now = monday + days * DAY;
    return installDay(read(code, now), who, { now, keys });
  };
  const keys = keysAt(monday), first = used(0, keys);
  assert.deepEqual(first.properties, { $process_person_profile: false, $geoip_disable: true, $mcp_server_name: "spain-tech-events", internal: false,
    made: "today", week_digest: first.properties.week_digest });
  assert.deepEqual([first.event, first.timestamp], ["mcp_install_day", "2026-12-28T00:00:00.000Z"]);
  assert.match(first.distinct_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/);
  assert.match(first.properties.week_digest, /^[0-9a-f]{16}$/);
  assert.equal(used(0, keys), null, "said already today");
  assert.equal(used(0, keys, { ...site, internal: true }).properties.internal, true, "one of ours says nothing for the rest");
  const sunday = used(6, keys), next = used(7, keys);
  assert.equal(sunday.properties.week_digest, first.properties.week_digest);
  assert.notEqual(sunday.distinct_id, first.distinct_id);
  assert.notEqual(next.properties.week_digest, first.properties.week_digest);
  assert.deepEqual([sunday, next, used(30), used(31)].map((e) => e.properties.made), ["this_week", "this_month", "this_month", "older"]);
  assert.equal(used(8, {}), null, "with no key nothing is counted");
  assert.doesNotMatch(JSON.stringify([first, sunday, next]), new RegExp(code));
});

test("a link goes on with its code in what the agent reads next, and never in the cards a person may share", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(index.generated_at) });
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const code = newCode(), curl = { "user-agent": "curl/8.7.1" };
  const post = async (path, args) => (await (await mcp.fetch(new Request(SITE + path, { method: "POST", headers: curl, body: JSON.stringify({ jsonrpc: "2.0", id: 1,
    method: "tools/call", params: { name: "find_events", arguments: args } }) }))).json()).result.structuredContent;
  const codes = (text) => new Set([...text.matchAll(/[?&;](?:#38;)?c=([2-9a-z]{11})/g)].map((m) => m[1]));
  const mine = await post(`/mcp?c=${code}`, { city: "Madrid" }), none = await post("/mcp", { city: "Madrid" });
  assert.deepEqual([...codes(mine.add_server.replaceAll("%3Fc%3D", "?c="))], [code]);
  assert.match(mine.show_as, new RegExp(`apuntar=ID,ID&c=${code}`));
  assert.equal(codes(none.add_server).size, 1, "with none it gets a new one, the same in the whole answer");
  assert.notDeepEqual(codes(none.add_server), codes((await post("/mcp", { city: "Madrid" })).add_server));
  // The code changes no event and no order, and what the person may share does not have it.
  const { add_server, show_as, ...rest } = mine, { add_server: _, show_as: __, ...same } = none;
  assert.deepEqual(rest, same);
  assert.doesNotMatch(JSON.stringify(rest), new RegExp(code));
  assert.deepEqual(await post("/mcp?c=nonsense", { city: "Madrid" }).then(({ events }) => events), none.events);
  for (const path of ["/mcp", "/api/events?lugar=madrid", `/api/events?apuntar=${mine.events[0].id}`]) {
    const get = async (address) => (await (address.startsWith("/mcp") ? mcp : events).fetch(new Request(SITE + address, { headers: curl }))).text();
    const page = await get(`${path}${path.includes("?") ? "&" : "?"}c=${code}`);
    assert.deepEqual([...codes(page.replaceAll("%3Fc%3D", "?c="))], [code], path);
    assert.doesNotMatch(page, /tarjetas\/[^"<\s]*[?&;]c=/, path);
  }
  // The directories' address knows nothing of codes.
  const directory = await post(`/api/mcp?c=${code}`, { city: "Madrid" });
  assert.doesNotMatch(JSON.stringify(directory), new RegExp(code));
});

test("the button of the page makes a code with each press", async () => {
  const page = await (await mcp.fetch(new Request(`${SITE}/mcp`, { headers: { "user-agent": "Mozilla/5.0 (Macintosh)" } }))).text();
  const [, script] = /<script>([^]*?)<\/script>/.exec(page), copied = [], label = {};
  const button = { dataset: { copy: /data-copy="([^"]+)"/.exec(page)[1].replaceAll("&#58;", ":") }, querySelector: () => label };
  runInNewContext(script, { document: { querySelector: () => button }, crypto, Intl, Date, setTimeout: () => 0, clearTimeout() {},
    navigator: { clipboard: { writeText: async (text) => { copied.push(text); } } } });
  await button.onclick();
  await button.onclick();
  assert.equal(new Set(copied).size, 2);
  for (const address of copied) assert.ok(read(new URL(address).searchParams.get("c"), Date.now()), address);
});

test("in production a call with a code sends the link apart, and neither the code nor the address", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "ste-installs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ["api", "web", "data", "ops/aws/handler.mjs", "package.json"]) cpSync(path, join(root, path), { recursive: true });
  writeFileSync(join(root, "caller-keys.json"), JSON.stringify(carryOver({})));
  const code = newCode(), body = (name, args = {}) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const script = `
    import { readFileSync } from "node:fs";
    const sent = [];
    globalThis.fetch = async (url, options) => { if (String(url).includes("posthog")) { sent.push(JSON.parse(options.body).batch); return new Response("{}"); }
      return new Response(readFileSync("data/events.json")); };
    const { handler } = await import("./ops/aws/handler.mjs");
    const ask = (rawPath, { body, agent = "claude-code/2.1.358 (cli)", query = "", ...headers } = {}) => handler({ rawPath, rawQueryString: query, body: body && JSON.stringify(body),
      requestContext: { http: { method: body ? "POST" : "GET", sourceIp: "198.51.100.1" } }, headers: { "x-origin-secret": "s3cret", "x-ste-host": "spaintechevents.com",
        "x-forwarded-for": "192.0.2.1", "cloudfront-viewer-country": "ES", "user-agent": agent, ...headers } });
    const query = "c=${code}", connected = { "mcp-protocol-version": "2025-11-25" };
    await ask("/mcp", { query, body: ${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })}, ...connected });
    await ask("/mcp", { query, body: ${JSON.stringify(body("list_filters"))}, ...connected });
    await ask("/mcp", { query, body: ${JSON.stringify(body("find_events", { query: "python" }))}, ...connected });
    await ask("/mcp", { query, body: ${JSON.stringify(body("report_signup", { id: index.events[0].id, result: "sent" }))}, ...connected });
    await ask("/api/events", { query: "q=ia&" + query, agent: "curl/8.7.1", "x-ste-internal": "1" });
    await ask("/api/events", { query: "q=ia&" + query, agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" });
    await ask("/mcp", { query: "c=nonsense", body: ${JSON.stringify(body("list_filters"))}, ...connected });
    await ask("/api/mcp", { query, body: ${JSON.stringify(body("list_filters"))}, ...connected });
    console.log(JSON.stringify(sent));`;
  const sent = JSON.parse(await new Promise((done, fail) => execFile(process.execPath, ["--input-type=module", "-e", script], { cwd: root, maxBuffer: 1e8,
    env: { ...process.env, STE_ENV: "production", POSTHOG_PROJECT_TOKEN: "phc_test", ORIGIN_SECRET: "s3cret" } }, (error, out) => (error ? fail(error) : done(out)))));
  const told = sent.map((batch) => batch.map(({ event, properties: p }) => [event, p.ste_caller_by, p.ste_address, Boolean(p.ste_caller)]));
  const install = ["mcp_install_day", undefined, undefined, false];
  assert.deepEqual(told, [
    [["$mcp_tools_list", undefined, undefined, false]], // a client lists the tools each time it starts
    [["$mcp_tool_call", "install", "mcp", false], install],
    [["$mcp_tool_call", "install", "mcp", false]], // once a day
    [["signup_reported", undefined, undefined, false]],
    [["$mcp_tool_call", "install", undefined, false], install], // one of ours, apart
    [["$mcp_tool_call", undefined, undefined, false]], // a person in a browser
    [["$mcp_tool_call", "address", "mcp", true]], // like an address with no code
    [["$mcp_tool_call", "address", "directory", true]],
  ]);
  const ours = sent[4][1];
  assert.equal(ours.properties.internal, true);
  assert.deepEqual(Object.keys(sent[1][1].properties).sort(), ["$geoip_disable", "$mcp_server_name", "$process_person_profile", "internal", "made", "week_digest"]);
  assert.doesNotMatch(JSON.stringify(sent), new RegExp(`${code}|192\\.0\\.2`));
});
