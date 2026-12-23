// Reading public pages in the browser's tabs (lib/camoufox.mjs): one tab per
// host, at most `max` of them in the browser at once.
const READ_MS = 75_000;
const CHALLENGE_TITLE = /just a moment|un momento|attention required|checking your browser/i;

/** The one error shape http.mjs knows to fall back from. */
export const browserError = (message) => Object.assign(new Error(message), { code: "browser_error" });

/** `read`, or a browser error once it has taken READ_MS. */
export async function inTime(read, late) {
  let timer;
  try {
    return await Promise.race([read, new Promise((_, reject) => { timer = setTimeout(() => reject(late()), READ_MS); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** A listing page needs a tab on its own origin, even when it takes a POST. */
async function navigate(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
  await page.waitForFunction((re) => !new RegExp(re, "i").test(document.title), CHALLENGE_TITLE.source,
    { timeout: 30_000 });
}

// The page's own fetch returns the original HTML, XML or JSON to the source.
async function readPage({ url, init }) {
  const response = await fetch(url, { ...init, credentials: "include", signal: AbortSignal.timeout(20_000) });
  return { status: response.status, url: response.url,
           challenge: response.headers.get("cf-mitigated") === "challenge", text: await response.text() };
}

/**
 * The tabs of the browser: one per host, `max` in all.
 * `withBrowser(read)` runs `read({ browser, tabs, users })` in its open browser.
 */
export function tabPool({ max, withBrowser }) {
  // Two navigations on the same host would interrupt each other. Wait outside
  // the session so queued requests never hold up a host's turn.
  const busy = new Map();
  async function withPage(url, read, reuse) {
    const host = new URL(url).host;
    while (busy.has(host) || busy.size >= max)
      await (busy.get(host) ?? Promise.race(busy.values()));
    const done = Promise.withResolvers();
    busy.set(host, done.promise);
    try {
      return await withBrowser(async ({ browser, tabs, users }) => {
        // Only idle tabs are in the map, ordered by last use.
        let page = reuse ? tabs.get(host) : null;
        if (page)
          tabs.delete(host);
        else if (tabs.size + users > max) {
          const oldest = tabs.keys().next().value;
          const stale = tabs.get(oldest);
          tabs.delete(oldest);
          await stale.close().catch(() => {});
        }
        try {
          if (!page || page.isClosed())
            page = await browser.newPage();
          const result = await read(page, url);
          if (reuse)
            tabs.set(host, page);
          return result;
        } finally {
          // A failed read discards only this tab, leaving other hosts alone.
          if (page && tabs.get(host) !== page)
            await page.close().catch(() => {});
        }
      });
    } finally {
      busy.delete(host);
      done.resolve();
    }
  }
  return {
    renderThroughBrowser: (url, render) => withPage(url, render, false),
    /** Reuse one tab per host while a source reads its pages. */
    fetchThroughBrowser(url, init) {
      return withPage(url, async (page) => {
        let result = page.url() === "about:blank" ? null : await page.evaluate(readPage, { url, init });
        if (!result || result.challenge) {
          await navigate(page, url);
          result = await page.evaluate(readPage, { url, init });
        }
        return result;
      }, true);
    },
  };
}
