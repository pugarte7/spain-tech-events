// How this project presents itself to every site it reads.
export const AGENT = "events-index-bot/1.0";

// One switch per site whose terms may not allow what the index does. Add its
// name to OFF and nothing of it is read again: neither the daily crawl nor the
// sign-up form that the MCP reads live. Its events leave in the next refresh,
// except those that another source also lists.
export const OFF = ["eventbrite", "ismsforum"];

export const SITES = {
  eventbrite: { sources: ["eventbrite"], hosts: /(?:^|\.)(?:eventbrite\.[a-z.]+|eventbriteapi\.com|evbstatic\.com)$/ },
  luma: { sources: ["luma", "luma-cities"], hosts: /(?:^|\.)(?:lu\.ma|luma\.com)$/ },
  ted: { sources: ["tedx"], hosts: /(?:^|\.)ted\.com$/ },
  ismsforum: { sources: ["ismsforum"], hosts: /(?:^|\.)ismsforum\.(?:com|es)$/ },
  dimedu: { sources: ["dimedu"], hosts: /(?:^|\.)(?:dimglobal\.ning\.com|peremarques\.net)$/ },
};

export function switchedOff(host, off = OFF) {
  const name = host.toLowerCase().replace(/:\d+$/, "").replace(/\.+$/, "");
  return off.some((site) => SITES[site].hosts.test(name));
}
export const sourcesOff = (off = OFF) => off.flatMap((site) => SITES[site].sources);

/** Check each destination before asking it, including short links and relative redirects. */
export async function readAllowed(url, init = {}, request = fetch) {
  for (let hop = 0; ; hop++) {
    const here = new URL(url);
    if (switchedOff(here.hostname)) throw Object.assign(new Error(`not read: ${here.hostname}`), { status: 403, unasked: true });
    const response = await request(url, { ...init, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    if (location === null) return response;
    await response.body?.cancel();
    const next = new URL(location, here);
    if (hop >= 20 || !/^https?:$/.test(next.protocol) || next.username || next.password) throw new TypeError("Invalid redirect");
    // Keep fetch's handling of credentials and POST bodies across redirects.
    const headers = new Headers(init.headers);
    if (next.origin !== here.origin) {
      for (const name of ["authorization", "cookie", "proxy-authorization", "host"]) headers.delete(name);
    }
    if (init.method === "POST" && [301, 302, 303].includes(response.status)) {
      init = { ...init, method: "GET", body: undefined };
      for (const name of ["content-type", "content-length", "content-encoding", "content-language", "content-location"]) headers.delete(name);
    }
    init = { ...init, headers };
    url = next.href;
  }
}

/** Clean an older snapshot before reusing it for a crawl or serving it from a cache.
 * A ticket link alone says nothing about who supplied the event. Mixed records
 * without field provenance must be rebuilt from their remaining sources. */
export function allowedIndex(index) {
  const off = new Set(sourcesOff());
  const events = index.events.flatMap(e => {
    if (off.has(e.source) || off.has(e.via) || e.also_sources?.some(name => off.has(name))) return [];
    if ((e.page_read || e.source === "conference-sites") && switchedOff(new URL(e.url).hostname)) return [];
    // Only the Eventbrite ticket reader sets price_read. Keep independently listed prices.
    if (!e.price_read || !OFF.includes("eventbrite")) return [e];
    const { price_read, ...listing } = e;
    return [{ ...listing, free: null, price_min: null, currency: null }];
  });
  const sources = Object.fromEntries(Object.entries(index.sources ?? {}).filter(([name]) => !off.has(name)));
  const refusals = Object.fromEntries(Object.entries(index.refusals ?? {}).filter(([host]) => !switchedOff(host)));
  return { ...index, events, count: events.length, sources, refusals };
}
