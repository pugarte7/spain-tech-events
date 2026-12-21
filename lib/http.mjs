// One request at a time per host, spaced out, retried when the host throttles.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const THROTTLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
