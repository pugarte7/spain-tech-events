// One request at a time per host, spaced out, retried when the host throttles.
// Every request says what it is. A site that refuses this name is not read,
// except the hosts in BROWSER_HOSTS: they get one more try in the browser
// (lib/camoufox.mjs), on when ATS_CAMOUFOX is 1. Camoufox changes the
// fingerprint, not the address, and solves no captcha: a refusal stays one,
// never a sign the source closed.
import { AGENT, OFF, readAllowed, switchedOff } from "../api/_reading.js";
import { browserEnabled, fetchThroughBrowser } from "./camoufox.mjs";
import { UNREAD } from "./refusals.mjs";
import { keptAnswers } from "./answers.mjs";
export { AGENT };
/** What each robots.txt asks for between two requests, when it is more than ours. */
const DELAY = { "agenda.accio.gencat.cat": 15_000, "ctftime.org": 10_000, "indico.cern.ch": 10_000, "oicyl.es": 10_000, "www.r-users.gal": 10_000,
  "www.redseguridad.com": 10_000, "www.eurographics.es": 10_000, "techmeetups.com": 5000, "ace.atlassian.com": 2000, "community.cncf.io": 2000, "community.linuxfoundation.org": 2000,
  "community.uipath.com": 2000, "friends.figma.com": 2000, "gdg.community.dev": 2000, "meetups.mulesoft.com": 2000, "trailblazercommunitygroups.com": 2000,
  "usergroups.adobe.com": 2000, "usergroups.databricks.com": 2000, "usergroups.snowflake.com": 2000, "usergroups.splunk.com": 2000, "usergroups.tableau.com": 2000, "www.startupgrind.com": 2000 };
const REFUSED = new Set([401, 403, 405]);
const THROTTLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The sites that the crawl opened in the browser before every request gave our name. No other joins them. */
export const BROWSER_HOSTS = new Set(["dev.events", "globalgamejam.org", "www.redseguridad.com"]);
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
/** What the browser takes over from, and what the plain request takes back when the browser gets it. */
const WALLED = new Set([403, 405, 429, 503]);
/** Hosts this run found needing the browser, to read there from the first request next time. */
const learned = new Set();
export const learnedBrowserHosts = () => [...learned].sort();

function retryAfter(value) {
  if (!value) return 0;
  return /^\d+$/.test(value) ? Number(value) * 1000 : Math.max(0, Date.parse(value) - Date.now()) || 0;
}

/** `closed` are the hosts that have refused us for a week: they are not asked.
 * `browserHosts` limits which ones may open the browser. `answers` are the ones of an earlier pass of this run. */
export function client({ interval = 1200, tries = 3, timeout = 30_000, fetchImpl = fetch, closed = new Set(), browserHosts = null,
  answers = keptAnswers(process.env.CRAWL_ANSWERS) } = {}) {
  const queues = new Map(), refused = new Map(), answered = new Set();
  // Hosts with a request that got no answer about its page. A 404 is an answer.
  const failed = new Set();
  const paused = new Map();
  // What an answer that is not a page says of its site.
  const settle = (host, error) => {
    if (REFUSED.has(error.status)) refused.set(host, error.status);
    if (![404, 410].includes(error.status)) failed.add(host);
    return error;
  };
  // `body`, when given, is posted as JSON.
  const get = (url, headers = {}, body = undefined) => {
    const host = new URL(url).host, wait = interval && Math.max(interval, DELAY[host] ?? 0);
    // An older pass might have followed a redirect to a site that is now off.
    const key = [url, headers, body, OFF];
    // Nobody was asked: a newer main may want to ask.
    const stop = (why, status = 403) => { throw Object.assign(new Error(`${why} ${host}`), { status, unasked: true }); };
    const ask = async () => {
      if (UNREAD.has(host) || switchedOff(host)) stop("not read:");
      if (closed.has(host)) failed.add(host);
      if (closed.has(host)) stop("refused for a week, waiting for someone to look:");
      // One refusal is an answer for the rest of this run.
      if (refused.has(host)) stop(refused.get(host), refused.get(host));
      const before = answers?.get(key);
      if (before && "text" in before) answered.add(host);
      if (before && "text" in before) return before.text;
      if (before) throw settle(host, Object.assign(new Error(before.message), { status: before.status }));
      if (paused.get(host) > Date.now()) throw Object.assign(new Error(`Retry-After ${host}`), { status: 429 });
      const browsable = () => browserEnabled() && (!browserHosts || browserHosts.has(host));
      // The browser reads the page itself after its navigation has passed a
      // bot check: headers and body then come from the page's own fetch.
      const viaBrowser = async () => {
        await sleep(wait);
        const read = await fetchThroughBrowser(url, {
          ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
          headers: { "user-agent": BROWSER_UA, "accept-language": "en;q=0.9,es;q=0.8", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
        });
        if (read.challenge)
          throw Object.assign(new Error(`challenge ${host} (through the browser too)`), { status: 403 });
        if (!Number.isInteger(read.status) || read.status >= 300)
          throw Object.assign(new Error(`${read.status} ${host} (through the browser)`), { status: read.status });
        answered.add(host);
        await sleep(wait);
        return read.text;
      };
      const walled = (error) => error.code === "browser_error" || (WALLED.has(Number(error.status)) && Number(error.status) !== 429);
      // A host that needed the browser once reads there from the first
      // request. Its own failure says nothing about the source: the plain
      // request then takes its usual turn.
      let browserRefused = false;
      if (browsable() && learned.has(host)) {
        try {
          return await viaBrowser();
        } catch (error) {
          if (!walled(error)) throw error;
          browserRefused = true;
        }
      }
      for (let attempt = 1; ; attempt++) {
        let res;
        try {
          res = await readAllowed(url, {
            ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
            headers: { "user-agent": AGENT, "accept-language": "en;q=0.9,es;q=0.8", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
            signal: AbortSignal.timeout(timeout),
          }, fetchImpl);
          if (res.ok) {
            // A connection can fail after the headers, while reading the body.
            const text = await res.text();
            answered.add(host);
            await sleep(wait);
            return text;
          }
          await res.body?.cancel();
        } catch (error) {
          if (error.unasked) throw error;
          res = { status: 0, error };
        }
        const delay = retryAfter(res.headers?.get("retry-after"));
        // A long server cooldown should not hold the daily job open.
        if (delay) paused.set(host, Date.now() + delay);
        if (attempt >= tries || delay > timeout || !(res.status === 0 || THROTTLE.has(res.status))) {
          // The plain client's answer stands: the browser only takes over
          // where the host refused, and its own failure says nothing about
          // the source.
          if (!browserRefused && browsable() && (learned.has(host) || WALLED.has(res.status))) {
            try {
              const text = await viaBrowser();
              learned.add(host);
              return text;
            } catch (error) {
              if (!walled(error)) throw error;
            }
          }
          await sleep(wait);
          throw settle(host, Object.assign(new Error(`${res.status || res.error?.name || "error"} ${host}`), { status: res.status }));
        }
        await sleep(Math.max(delay, wait, interval * 4 ** attempt));
      }
    };
    const run = (queues.get(host) ?? Promise.resolve()).then(ask);
    if (answers) run.then((text) => answers.set(key, { text }),
      ({ status, message, unasked }) => { if (!unasked) answers.set(key, { status, message }); }).catch(() => {});
    queues.set(host, run.catch(() => {}));
    return run;
  };
  return { refused, answered, failed, text: get, json: async (url, headers, body) => JSON.parse(await get(url, headers, body)) };
}

/** Every JSON-LD object in a page, including lists and schema.org graphs. */
export function jsonLd(html) {
  const out = [];
  for (const [, body] of html.matchAll(/<script\b[^>]*\stype\s*=\s*["']application\/ld\+json(?:;[^"']*)?["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      for (const node of [JSON.parse(body)].flat()) {
        if (!node || typeof node !== "object") continue;
        out.push(node);
        if (Array.isArray(node["@graph"])) out.push(...node["@graph"].filter(Boolean));
      }
    } catch { /* a broken block is not ours to fix */ }
  }
  return out;
}
