// Offline: a stand-in for Camoufox, never a real source.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({ resolve: (name, context, next) => (name === "camoucat"
  ? { url: "data:text/javascript,export const Camoucat = () => globalThis.openCamoufox()", shortCircuit: true } : next(name, context)) });
process.env.ATS_CAMOUFOX = "1";
const { AGENT, BROWSER_HOSTS, client } = await import("../lib/http.mjs");

test("the crawl opens the browser for three sites that refuse it, and for no other", async () => {
  assert.deepEqual([...BROWSER_HOSTS], ["dev.events", "globalgamejam.org", "www.redseguridad.com"]);
  const read = [], agents = new Set();
  globalThis.openCamoufox = async () => Object.assign(new EventEmitter(), { close: async () => {}, newPage: async () => {
    let at = "about:blank";
    return { url: () => at, isClosed: () => false, close: async () => {}, goto: async (url) => { at = url; }, waitForFunction: async () => {},
      evaluate: async (_, { url }) => { read.push(url); return { url, challenge: false, status: 200, text: "page" }; } };
  } });
  const http = client({ interval: 0, tries: 1, browserHosts: BROWSER_HOSTS, fetchImpl: async (_, { headers }) => { agents.add(headers["user-agent"]); return new Response("", { status: 403 }); } });
  assert.equal(await http.text("https://dev.events/ES"), "page");
  await assert.rejects(http.text("https://www.rootedcon.com/"), /403 www\.rootedcon\.com/);
  assert.deepEqual(read, ["https://dev.events/ES"]);
  assert.deepEqual([...agents], [AGENT], "the first request always says our name");
  assert.deepEqual([[...http.refused.keys()], [...http.failed]], [["www.rootedcon.com"], ["www.rootedcon.com"]]);
});
