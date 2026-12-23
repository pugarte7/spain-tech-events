import { SITE } from "../api/_discovery.js";
import { eventsUrl } from "../api/_open.js";
import { eventCount } from "./landing.mjs";

const pages = { es: `${SITE}/`, en: `${SITE}/en/` };

export function sitemap(index) {
  const day = new Date(index.generated_at).toISOString().slice(0, 10);
  const alternates = Object.entries(pages).map(([lang, url]) =>
    `    <xhtml:link rel="alternate" hreflang="${lang}" href="${url}"/>`).join("\n");
  const entries = Object.values(pages).map(url => `  <url>
    <loc>${url}</loc>
    <lastmod>${day}</lastmod>
${alternates}
  </url>`);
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

Event searches return up to eight results in Spanish and a link to the next page.

- [AI events in Madrid](${eventsUrl(SITE, { q: "ia", lugar: "madrid" })})
- [Free online events](${eventsUrl(SITE, { lugar: "online", gratis: "si" })})
- [Hackathons across Spain](${eventsUrl(SITE, { tipo: "hackathon" })})

Search by topic (\`q\`), city or region (\`lugar\`), or event type (\`tipo\`). The filters \`lugar=online\` and \`gratis=si\` select online and free events. The date filters \`desde\` and \`hasta\` take YYYY-MM-DD.
`;
}
