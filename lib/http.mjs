// One request at a time per host, spaced out, retried when the host throttles.
// A host that still refuses after the retries (403, 405, 429, 503, a
// challenge, a dropped connection) gets one more try in the browser
// (lib/camoufox.mjs), on when ATS_CAMOUFOX is 1. Camoufox changes the
// fingerprint, not the address, and solves no captcha: a refusal stays one,
// never a sign the source closed.
import { browserEnabled, fetchThroughBrowser } from "./camoufox.mjs";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const THROTTLE = new Set([429, 500, 502, 503, 504]);
const REFUSED = new Set([403, 405, 429, 503]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Hosts this run found needing the browser, to read there from the first request next time. */
const learned = new Set();
export const learnedBrowserHosts = () => [...learned].sort();

function retryAfter(value) {
  if (!value) return 0;
  return /^\d+$/.test(value) ? Number(value) * 1000 : Math.max(0, Date.parse(value) - Date.now()) || 0;
}

export function client({ interval = 1200, tries = 3, timeout = 30_000, fetchImpl = fetch } = {}) {
  const queues = new Map();
  const paused = new Map();
  // `body`, when given, is posted as JSON.
  const get = (url, headers = {}, body = undefined) => {
    const host = new URL(url).host;
    const run = (queues.get(host) ?? Promise.resolve()).then(async () => {
      if (paused.get(host) > Date.now()) throw Object.assign(new Error(`Retry-After ${host}`), { status: 429 });
      // The browser reads the page itself after its navigation has passed a
      // bot check: headers and body then come from the page's own fetch.
      const viaBrowser = async () => {
        await sleep(interval);
        const read = await fetchThroughBrowser(url, {
          ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
          headers: { "user-agent": UA, "accept-language": "en;q=0.9,es;q=0.8", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
        });
        if (read.challenge)
          throw Object.assign(new Error(`challenge ${host} (through the browser too)`), { status: 403 });
        if (!Number.isInteger(read.status) || read.status >= 300)
          throw Object.assign(new Error(`${read.status} ${host} (through the browser)`), { status: read.status });
        await sleep(interval);
        return read.text;
      };
      // A host that needed the browser once reads there from the first
      // request. Its own failure says nothing about the source: the plain
      // request then takes its usual turn.
      let browserRefused = false;
      if (browserEnabled() && learned.has(host)) {
        try {
          return await viaBrowser();
        } catch (error) {
          if (error.code !== "browser_error" && !(REFUSED.has(Number(error.status)) && Number(error.status) !== 429))
            throw error;
          browserRefused = true;
        }
      }
      for (let attempt = 1; ; attempt++) {
        let res;
        try {
          res = await fetchImpl(url, {
            ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
            headers: { "user-agent": UA, "accept-language": "en;q=0.9,es;q=0.8", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
            signal: AbortSignal.timeout(timeout),
          });
          if (res.ok) {
            // A connection can fail after the headers, while reading the body.
            const text = await res.text();
            await sleep(interval);
            return text;
          }
          await res.body?.cancel();
        } catch (error) {
          res = { status: 0, error };
        }
        const delay = retryAfter(res.headers?.get("retry-after"));
        // A long server cooldown should not hold the daily job open.
        if (delay) paused.set(host, Date.now() + delay);
        if (attempt >= tries || delay > timeout || !(res.status === 0 || THROTTLE.has(res.status))) {
          // The plain client's answer stands: the browser only takes over
          // where the host refused, and its own failure says nothing about
          // the source.
          if (!browserRefused && browserEnabled() && (learned.has(host) || (res.status !== 0 && REFUSED.has(res.status)))) {
            try {
              const text = await viaBrowser();
              learned.add(host);
              return text;
            } catch (error) {
              if (error.code !== "browser_error" && !(REFUSED.has(Number(error.status)) && Number(error.status) !== 429))
                throw error;
            }
          }
          await sleep(interval);
          throw Object.assign(new Error(`${res.status || res.error?.name || "error"} ${host}`), { status: res.status });
        }
        await sleep(Math.max(delay, interval * 4 ** attempt));
      }
    });
    queues.set(host, run.catch(() => {}));
    return run;
  };
  return { text: get, json: async (url, headers, body) => JSON.parse(await get(url, headers, body)) };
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
