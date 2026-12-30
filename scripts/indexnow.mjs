// Tell the search engines behind IndexNow (Bing, Yandex, Naver and others;
// Google is not one) which pages changed today. daily.yml runs it once a day,
// after the deploy that follows the crawl.
//   node scripts/indexnow.mjs --dry-run   lists the addresses, sends nothing
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SITE } from "../api/_discovery.js";

// Public by design: the site serves it at /<key>.txt (web/), which proves the domain is ours.
export const KEY = "a1c2568d7a8cda9ed42036d91c2d1c9a";

export const changed = (sitemap, day) =>
  [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].filter(([, , date]) => date >= day).map(([, url]) => url);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sitemap = readFileSync(new URL("../_site/public/sitemap.xml", import.meta.url), "utf8");
  const urlList = changed(sitemap, new Date().toISOString().slice(0, 10));
  console.log(urlList.join("\n") || "Nothing changed.");
  if (urlList.length && !process.argv.includes("--dry-run")) {
    const answer = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!answer.ok) throw new Error(`IndexNow answered ${answer.status}`);
    console.log(`IndexNow answered ${answer.status} for ${urlList.length} addresses.`);
  }
}
