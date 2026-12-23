// One request at a time per host, spaced out, retried when the host throttles.
// Every request says what it is. A site that refuses this name is not read.
import { AGENT, switchedOff } from "../api/_reading.js";
import { UNREAD } from "./refusals.mjs";
export { AGENT };
/** What each robots.txt asks for between two requests, when it is more than ours. */
const DELAY = { "agenda.accio.gencat.cat": 15_000, "ctftime.org": 10_000, "indico.cern.ch": 10_000, "oicyl.es": 10_000, "www.r-users.gal": 10_000,
  "www.redseguridad.com": 10_000, "www.eurographics.es": 10_000, "techmeetups.com": 5000, "ace.atlassian.com": 2000, "community.cncf.io": 2000, "community.linuxfoundation.org": 2000,
  "community.uipath.com": 2000, "friends.figma.com": 2000, "gdg.community.dev": 2000, "meetups.mulesoft.com": 2000, "trailblazercommunitygroups.com": 2000,
  "usergroups.adobe.com": 2000, "usergroups.databricks.com": 2000, "usergroups.snowflake.com": 2000, "usergroups.splunk.com": 2000, "usergroups.tableau.com": 2000, "www.startupgrind.com": 2000 };
const REFUSED = new Set([401, 403, 405]);
const THROTTLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function retryAfter(value) {
  if (!value) return 0;
  return /^\d+$/.test(value) ? Number(value) * 1000 : Math.max(0, Date.parse(value) - Date.now()) || 0;
}

/** `closed` are the hosts that have refused us for a week: they are not asked. */
export function client({ interval = 1200, tries = 3, timeout = 30_000, fetchImpl = fetch, closed = new Set() } = {}) {
  const queues = new Map(), refused = new Map(), answered = new Set();
  const paused = new Map();
  // `body`, when given, is posted as JSON.
  const get = (url, headers = {}, body = undefined) => {
    const host = new URL(url).host, wait = interval && Math.max(interval, DELAY[host] ?? 0);
    const stop = (why, status = 403) => { throw Object.assign(new Error(`${why} ${host}`), { status }); };
    const run = (queues.get(host) ?? Promise.resolve()).then(async () => {
      if (UNREAD.has(host) || switchedOff(host)) stop("not read:");
      if (closed.has(host)) stop("refused for a week, waiting for someone to look:");
      // One refusal is an answer for the rest of this run.
      if (refused.has(host)) stop(refused.get(host), refused.get(host));
      if (paused.get(host) > Date.now()) throw Object.assign(new Error(`Retry-After ${host}`), { status: 429 });
      for (let attempt = 1; ; attempt++) {
        let res;
        try {
          res = await fetchImpl(url, {
            ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
            headers: { "user-agent": AGENT, "accept-language": "en;q=0.9,es;q=0.8", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
            signal: AbortSignal.timeout(timeout),
          });
          if (res.ok) {
            // A connection can fail after the headers, while reading the body.
            const text = await res.text();
            answered.add(host);
            await sleep(wait);
            return text;
          }
          await res.body?.cancel();
        } catch (error) {
          res = { status: 0, error };
        }
        if (REFUSED.has(res.status)) refused.set(host, res.status);
        const delay = retryAfter(res.headers?.get("retry-after"));
        // A long server cooldown should not hold the daily job open.
        if (delay) paused.set(host, Date.now() + delay);
        if (attempt >= tries || delay > timeout || !(res.status === 0 || THROTTLE.has(res.status))) {
          await sleep(wait);
          throw Object.assign(new Error(`${res.status || res.error?.name || "error"} ${host}`), { status: res.status });
        }
        await sleep(Math.max(delay, wait, interval * 4 ** attempt));
      }
    });
    queues.set(host, run.catch(() => {}));
    return run;
  };
  return { refused, answered, text: get, json: async (url, headers, body) => JSON.parse(await get(url, headers, body)) };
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
