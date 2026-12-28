import { createHash } from "node:crypto";
import { SITE } from "../api/_discovery.js";
import { eventsUrl } from "../api/_open.js";
import { eventCount } from "./landing.mjs";

// Track changes to published HTML, not the clock of the last crawl.
export function revision(html, previous, day) {
  // Only hosted builds include the live star count. It does not change the page's subject.
  const content = html.replace(/<span data-stars[^>]*>[^<]*<\/span>/, "");
  const hash = createHash("sha256").update(content).digest("hex").slice(0, 20);
  return previous?.hash === hash ? previous : { hash, lastmod: day };
}

export function sitemap(pairs, history) {
  const entries = pairs.flatMap(paths => {
    const alternates = Object.entries(paths).map(([lang, path]) =>
      `    <xhtml:link rel="alternate" hreflang="${lang}" href="${SITE}${path}"/>`).join("\n");
    return Object.values(paths).map(path => `  <url>
    <loc>${SITE}${path}</loc>${history[path] ? `
    <lastmod>${history[path].lastmod}</lastmod>` : ""}
${alternates}
  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>
`;
}

export function llms(index) {
  const events = eventCount(index);
  const groups = index.communities?.length;
  const communities = groups == null ? "" : ` and ${groups} ${groups === 1 ? "community" : "communities"}`;
  return `# Spain Tech Events

> A free, daily index of tech events and communities in Spain.

The index covers ${events} ${events === 1 ? "event" : "events"}${communities}. No sign-up or API key is required.

## Ask an agent

Paste ${SITE}/mcp into a chat and ask about upcoming meetups, conferences, workshops, hackathons, local groups or how to register.

## Agents that can only open web pages

- [Agenda in Spanish](${SITE}/eventos/)
- [Agenda in English](${SITE}/en/events/)

Event searches return up to 30 results in Spanish and a link to the next page when there are more.

- [AI events in Madrid](${eventsUrl(SITE, { q: "ia", lugar: "madrid" })})
- [Free online events](${eventsUrl(SITE, { lugar: "online", gratis: "si" })})
- [Hackathons across Spain](${eventsUrl(SITE, { tipo: "hackathon" })})

Search by topic (\`q\`), city or region (\`lugar\`), or event type (\`tipo\`). The filters \`lugar=online\` and \`gratis=si\` select online and free events, and \`cfp=open\` the ones that take proposals for talks. The date filters \`desde\` and \`hasta\` take YYYY-MM-DD, DD/MM/YYYY and words such as \`mañana\`.
`;
}
