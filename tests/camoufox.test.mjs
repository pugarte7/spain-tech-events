// Offline: a stand-in for Camoufox, never a real source.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { registerHooks } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const FAKE = "data:text/javascript,export const Camoucat = (options) => globalThis.openCamoufox(options)";
registerHooks({ resolve: (name, context, next) => (name === "camoucat" ? { url: FAKE, shortCircuit: true } : next(name, context)) });
delete process.env.BROWSER_USE_API_KEY;
process.env.ATS_CAMOUFOX = "1";
process.env.ATS_MIN_INTERVAL_MS = "0";
const { client, learnedBrowserHosts } = await import("../lib/http.mjs");
const browser = await import("../lib/camoufox.mjs");

const opened = [];
let answer = () => ({ status: 200, text: '{"events":[1]}' });
/** One browser: `answer(url)` is what its pages' fetch gets. */
function fake() {
  const it = new EventEmitter();
  it.pages = 0;
  it.newPage = async () => {
    it.pages++;
    let at = "about:blank";
    return { url: () => at, isClosed: () => false, close: async () => {}, goto: async (url) => { at = url; },
             waitForFunction: async () => {}, evaluate: async (_, { url }) => ({ url, challenge: false, ...await answer(url, it) }) };
  };
  it.close = async () => it.emit("disconnected");
  return it;
}
globalThis.openCamoufox = async (options) => {
  opened.push({ options, browser: fake() });
  return opened.at(-1).browser;
};
/** What a plain request gets, and the ones that were made. */
function plain(t, status) {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => { urls.push(String(url)); return Response.json({ events: ["plain"] }, { status }); });
  return urls;
}
/** A client whose plain request tries once and pauses for nothing. */
const once = () => client({ interval: 0, tries: 0 });

test("a refused host is read through Camoufox, and from then on at once", async (t) => {
  const urls = plain(t, 403);
  assert.deepEqual(await once().json("https://wall.test/a"), { events: [1] });
  assert.deepEqual(await once().json("https://wall.test/b"), { events: [1] });
  assert.deepEqual(urls, ["https://wall.test/a"]);
  assert.deepEqual(learnedBrowserHosts(), ["wall.test"]);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].browser.pages, 1, "one tab per host");
  const { headless, humanize, os, handleSIGTERM } = opened[0].options;
  assert.deepEqual({ headless, humanize, handleSIGTERM }, { headless: process.platform === "linux" ? "virtual" : true, humanize: true, handleSIGTERM: false });
  assert.ok(["linux", "macos", "windows"].includes(os));
  assert.equal(process.env.CAMOUCAT_TELEMETRY, "0");
  const prefs = opened[0].options.firefox_user_prefs;
  assert.deepEqual([prefs["network.proxy.type"], prefs["network.proxy.failover_direct"]], [2, false]);
  const rule = decodeURIComponent(prefs["network.proxy.autoconfig_url"].split(",")[1]);
  const route = runInNewContext(rule + "; FindProxyForURL");
  for (const host of ["www.eventbrite.com", "events.eventbrite.co.uk", "ISMSForum.es.", "ismsforum.com"])
    assert.equal(route("", host), "PROXY 127.0.0.1:1");
  for (const host of ["dev.events", "globalgamejam.org", "www.redseguridad.com", "notismsforum.es"])
    assert.equal(route("", host), "DIRECT");
});

test("a host that answers plain requests never opens a tab", async (t) => {
  plain(t, 200);
  const before = opened[0].browser.pages;
  assert.deepEqual(await once().json("https://open.test/a"), { events: ["plain"] });
  assert.equal(opened[0].browser.pages, before);
});

test("refused in Camoufox too, a learned host still gets the plain request", async (t) => {
  const urls = plain(t, 200);
  answer = () => ({ status: 403, text: "" });
  assert.deepEqual(await once().json("https://wall.test/c"), { events: ["plain"] });
  assert.equal(urls.length, 1);
});

test("a browser that goes is opened again once", async (t) => {
  plain(t, 403);
  const count = opened.length;
  answer = async (_, it) => {
    if (it !== opened[count - 1].browser) return { status: 200, text: '{"events":[2]}' };
    await it.close();
    throw new Error("Target closed");
  };
  assert.deepEqual(await once().json("https://wall.test/d"), { events: [2] });
  assert.equal(opened.length, count + 1);
});

test("where it does not open it is tried once, said once, and the plain request stands", async (t) => {
  await browser.closeBrowser();
  const urls = plain(t, 200);
  let tries = 0;
  globalThis.openCamoufox = async () => { tries++; throw new Error("libgtk-3.so.0 is missing\nstack"); };
  const said = [];
  t.mock.method(process.stderr, "write", (line) => said.push(line));
  assert.deepEqual(await Promise.all(["a", "b"].map((page) => once().json(`https://listed.test/${page}`))),
                   [{ events: ["plain"] }, { events: ["plain"] }]);
  assert.deepEqual(await once().json("https://wall.test/e"), { events: ["plain"] });
  assert.equal(urls.length, 3);
  assert.equal(tries, 1);
  assert.equal(said.length, 1);
  assert.match(said[0], /Camoufox did not open: libgtk-3\.so\.0 is missing\n$/);
  assert.ok(!browser.browserEnabled());
});
