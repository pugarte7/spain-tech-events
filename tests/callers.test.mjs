// The code that counts users (api/_callers.js): the same for one person during four weeks, never the address, and
// impossible to repeat once a deploy has left its key out (scripts/caller-keys.mjs, scripts/deploy_aws.sh).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { caller, connection, identity, opener, periodOf, weekOf } from "../api/_callers.js";
import { carryOver } from "../scripts/caller-keys.mjs";

const DAY = 86_400_000, monday = Date.parse("2026-12-28T09:00:00Z");
const keys = { "2026-12-28": "a".repeat(64), "2027-01-25": "b".repeat(64) };
const from = (ip, agent = "claude-code/2.1.358 (cli)", country = "ES") => ({ ...(ip && { "x-forwarded-for": ip }), "user-agent": agent, "cloudfront-viewer-country": country });
const call = (meta) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_filters", arguments: {}, ...(meta && { _meta: meta }) } });
const CLAUDE_CHAT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claude-user@anthropic.com)";

test("periods are four whole weeks from a Monday, by Spain's clock", () => {
  for (const [now, start] of [["2026-12-28T09:00:00Z", "2026-12-28"], ["2027-01-24T09:00:00Z", "2026-12-28"], ["2027-01-25T09:00:00Z", "2027-01-25"],
    ["2026-12-27T22:59:59Z", "2026-11-30"], ["2026-12-27T23:00:00Z", "2026-12-28"]]) assert.equal(periodOf(Date.parse(now)), start, now);
  assert.equal(periodOf(monday, 1), "2027-01-25");
  for (let i = 0; i < 60; i++) assert.equal(new Date(periodOf(monday + i * 9 * DAY)).getUTCDay(), 1);
});

test("a connection is an IPv4 address or the first half of an IPv6 one", () => {
  for (const [ip, one] of [["192.0.2.1", "192.0.2.1"], ["::ffff:192.0.2.1", "192.0.2.1"], ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2"],
    ["2001:0DB8:0001:0002::9", "2001:db8:1:2"], ["2001:db8::1", "2001:db8:0:0"]]) assert.equal(connection(ip), one);
});

test("ChatGPT's own user id counts first, and what many people share counts nobody", () => {
  const address = { by: "address", id: "192.0.2.1" }, shared = { by: "shared" };
  const subject = call({ "openai/subject": "v1/abcdefgh" });
  assert.deepEqual(identity(from("192.0.2.1", "openai-mcp/1.0.0", "US"), subject), { by: "account", id: "v1/abcdefgh" });
  assert.deepEqual(identity(from("192.0.2.1", "openai-mcp/1.0.0"), [{ method: "ping" }, subject]).by, "account");
  for (const wrong of [undefined, null, 7, {}, "", "short"]) assert.deepEqual(identity(from("192.0.2.1", "openai-mcp/1.0.0"), call({ "openai/subject": wrong })), shared);
  for (const agent of ["Claude-User", CLAUDE_CHAT, "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)", "Google"])
    assert.deepEqual(identity(from("192.0.2.1", agent), call()), shared, agent);
  for (const agent of ["Claude-User (claude-code/2.1.358; +https://support.anthropic.com/)", "Cursor/1.0.0", "opencode/latest/2.5.1/cli", "codex_cli_rs/1.0", "curl/8.7.1", undefined])
    assert.deepEqual(identity(from("192.0.2.1", agent), call()), address, agent);
  assert.deepEqual(identity(from("192.0.2.1", "Cursor/1.0.0", "US"), call()), shared, "machines in the cloud");
  for (const ip of [null, "", "unknown", "10.0.0.7", "192.168.1.9", "::1", "fd00::1", "fe80::1"]) assert.deepEqual(identity(from(ip), call()), shared, ip);
  assert.deepEqual(identity(from("10.0.0.7, 192.0.2.1"), null), address, "the last one is CloudFront's");
});

test("one person keeps one code for four weeks, in every client, and nothing sent holds the address, the id or the key", () => {
  const code = (headers, now = monday, msg = call()) => caller("connector", headers, msg, { now, keys });
  const mine = code(from("192.0.2.1"));
  assert.deepEqual({ ...mine, ste_caller: "" }, { ste_via: "connector", ste_caller_by: "address", ste_caller: "" });
  assert.match(mine.ste_caller, /^[0-9a-f]{16}$/);
  assert.equal(code(from("192.0.2.1", "opencode/latest/2.5.1/cli"), monday + 27 * DAY).ste_caller, mine.ste_caller);
  assert.equal(opener(from("192.0.2.1", "curl/8.7.1"), { now: monday, keys }).ste_caller, mine.ste_caller, "with only the link too");
  assert.notEqual(code(from("192.0.2.2")).ste_caller, mine.ste_caller);
  assert.notEqual(code(from("192.0.2.1"), monday + 28 * DAY).ste_caller, mine.ste_caller);
  const chat = code(from("192.0.2.1", "openai-mcp/1.0.0"), monday, call({ "openai/subject": "v1/secret-subject" }));
  assert.equal(chat.ste_caller_by, "account");
  assert.doesNotMatch(JSON.stringify([mine, chat]), /192\.0|secret-subject|aaaa/);
  assert.deepEqual(code(from("192.0.2.1"), monday + 56 * DAY), { ste_via: "connector", ste_caller_by: "address" }, "with no key there is no code");
  assert.deepEqual(code(from("192.0.2.1", "Claude-User")), { ste_via: "connector", ste_caller_by: "shared" });
  assert.deepEqual(opener(from("192.0.2.1", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15"), { now: monday, keys }), {}, "a browser is no agent");
});

test("a deploy keeps the keys in use, makes the missing ones and leaves out the past", () => {
  const first = carryOver({}, monday);
  assert.deepEqual(Object.keys(first), ["2026-12-28", "2027-01-25", "week-2026-12-28", "week-2027-01-04", "week-2027-01-11", "week-2027-01-18"]);
  for (const key of Object.values(first)) assert.match(key, /^[0-9a-f]{64}$/);
  assert.deepEqual(carryOver(first, monday + 6 * DAY), first);
  const next = carryOver(first, monday + 7 * DAY);
  assert.deepEqual(Object.keys(next), ["2026-12-28", "2027-01-25", "week-2027-01-04", "week-2027-01-11", "week-2027-01-18", "week-2027-01-25"], "the key of a week ends with it");
  assert.equal(next["week-2027-01-04"], first["week-2027-01-04"]);
  const later = carryOver(first, monday + 28 * DAY);
  assert.deepEqual(Object.keys(later).slice(0, 3), ["2027-01-25", "2027-02-22", "week-2027-01-25"]);
  assert.equal(later["2027-01-25"], first["2027-01-25"]);
});

// scripts/deploy_aws.sh with a pretended `aws` whose function has the package of the deploy before.
test("deploying carries the keys from one package to the next, prints none and leaves none behind", (t) => {
  const root = mkdtempSync(join(tmpdir(), "ste-deploy-")), at = (...path) => join(root, ...path);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ["api", "web/fonts", "web/calendar.js", "web/code.js", "data/municipalities.json", "data/places.json", "ops/aws/handler.mjs", "package.json", "scripts"])
    cpSync(path, at("repo", path), { recursive: true });
  for (const built of ["index.html", "app.js", "style.css", "api/v1/events.json", ".well-known/skills/index.json"]) {
    mkdirSync(at("repo/_site/public", built, ".."), { recursive: true });
    writeFileSync(at("repo/_site/public", built), "x");
  }
  for (const dir of ["bin", "tmp"]) mkdirSync(at(dir));
  writeFileSync(at("bin/aws"), `#!/usr/bin/env bash
case "$1 $2" in
  "lambda get-function") echo "file://${at("live.zip")}";;
  "lambda update-function-code") for a in "$@"; do case "$a" in fileb://*) cp "\${a#fileb://}" "${at("live.zip")}";; esac; done;;
  "cloudfront create-invalidation") echo I1;;
esac
`);
  chmodSync(at("bin/aws"), 0o755);
  const deploy = () => execFileSync("bash", [at("repo/scripts/deploy_aws.sh")], { encoding: "utf8", stdio: "pipe",
    env: { ...process.env, PATH: `${at("bin")}:${process.env.PATH}`, TMPDIR: at("tmp"), RUNNER_TEMP: at("tmp"), AWS_SITE_BUCKET: "b", AWS_DISTRIBUTION: "d" } });
  const inUse = () => JSON.parse(execFileSync("unzip", ["-p", at("live.zip"), "caller-keys.json"], { encoding: "utf8" }));
  execFileSync("zip", ["-qj", at("live.zip"), at("repo/package.json")]);
  let log = deploy();
  const made = inUse();
  assert.deepEqual(Object.keys(made).slice(0, 3), [periodOf(Date.now()), periodOf(Date.now(), 1), `week-${weekOf(Date.now())}`]);
  log += deploy();
  assert.deepEqual(inUse(), made);
  for (const key of Object.values(made)) assert.ok(!log.includes(key));
  assert.deepEqual(readdirSync(at("tmp")).filter((name) => !name.startsWith("node-")), []);
  assert.ok(!existsSync(at("repo/caller-keys.json")));
  // A package that cannot be read stops the deploy and stays as it was.
  writeFileSync(at("live.zip"), "broken");
  assert.throws(deploy);
  assert.equal(readFileSync(at("live.zip"), "utf8"), "broken");
});

test("in production every way in says how it came and who, and the address stays here", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "ste-callers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ["api", "web", "data", "ops/aws/handler.mjs", "package.json"]) cpSync(path, join(root, path), { recursive: true });
  writeFileSync(join(root, "caller-keys.json"), JSON.stringify(carryOver({})));
  const code = `
    import { readFileSync } from "node:fs";
    const sent = [];
    globalThis.fetch = async (url, options) => { if (String(url).includes("posthog")) { sent.push(...JSON.parse(options.body).batch); return new Response("{}"); }
      return new Response(readFileSync("data/events.json")); };
    const { handler } = await import("./ops/aws/handler.mjs");
    const ask = (rawPath, { body, agent = "claude-code/2.1.358 (cli)", query = "", ...headers } = {}) => handler({ rawPath, rawQueryString: query, body: body && JSON.stringify(body),
      requestContext: { http: { method: body ? "POST" : "GET", sourceIp: "198.51.100.1" } }, headers: { "x-origin-secret": "s3cret", "x-ste-host": "spaintechevents.com",
        "x-forwarded-for": "192.0.2.1", "cloudfront-viewer-country": "ES", "user-agent": agent, ...headers } });
    const body = ${JSON.stringify(call())}, connected = { "mcp-protocol-version": "2025-11-25" };
    await ask("/mcp", { body, ...connected });
    await ask("/mcp", { body, agent: "curl/8.7.1" });
    await ask("/mcp", { agent: "Claude-User (claude-code/2.1.358; +https://support.anthropic.com/)" });
    await ask("/api/events", { query: "q=ia", agent: ${JSON.stringify(CLAUDE_CHAT)} });
    await ask("/api/events", { query: "formato=json", agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" });
    await ask("/mcp", { body, ...connected, "x-forwarded-for": "198.51.100.1" });
    await ask("/mcp", { body, ...connected, "x-ste-internal": "1" });
    console.log(JSON.stringify(sent));`;
  const sent = JSON.parse(await new Promise((done, fail) => execFile(process.execPath, ["--input-type=module", "-e", code], { cwd: root, maxBuffer: 1e8,
    env: { ...process.env, STE_ENV: "production", POSTHOG_PROJECT_TOKEN: "phc_test", ORIGIN_SECRET: "s3cret" } }, (error, out) => (error ? fail(error) : done(out)))));
  const [first] = sent.map((e) => e.properties.ste_caller);
  assert.match(first, /^[0-9a-f]{16}$/);
  assert.deepEqual(sent.map(({ event, properties: p }) => [event, p.internal, p.ste_via, p.ste_caller_by, p.ste_caller]), [
    ["$mcp_tool_call", false, "connector", "address", first], ["$mcp_tool_call", false, "link", "address", first], ["link_opened", false, "link", "address", first],
    ["$mcp_tool_call", false, "link", "shared", undefined], ["$mcp_tool_call", false, undefined, undefined, undefined],
    ["$mcp_tool_call", false, "connector", "shared", undefined], ["$mcp_tool_call", true, "connector", "address", first]]);
  assert.doesNotMatch(JSON.stringify(sent), /192\.0\.2|198\.51/);
});
