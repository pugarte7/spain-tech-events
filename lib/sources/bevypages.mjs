// Bevy hosts the chapter sites of vendor communities. Its robots.txt closes
// /api/ and asks for two seconds between requests, so this reads what it does
// announce: the chapter list, the monthly event sitemaps and the event pages.
// The page's schema.org block names the host and the speakers: never kept.
import { cityIn } from "../classify.mjs";
import { collect, inSpain } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { jsonLd } from "../http.mjs";
import { polite } from "../polite.mjs";
import { fromLd } from "./brandagendas.mjs";

export const HOSTS = {
  "gdg.community.dev": "Google Developer Groups", "ace.atlassian.com": "Atlassian Community",
  "trailblazercommunitygroups.com": "Salesforce Trailblazer Community", "meetups.mulesoft.com": "MuleSoft Meetups",
  "community.uipath.com": "UiPath Community", "usergroups.snowflake.com": "Snowflake User Groups",
  "usergroups.tableau.com": "Tableau User Groups", "usergroups.databricks.com": "Databricks User Groups",
  "usergroups.adobe.com": "Adobe User Groups", "usergroups.splunk.com": "Splunk User Groups",
  "friends.figma.com": "Friends of Figma", "www.startupgrind.com": "Startup Grind",
  "community.linuxfoundation.org": "Linux Foundation",
};
const MAX_EVENTS = 40, EXTRA_WAIT = 900;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Spanish chapters, by the slug that starts their event links. The page's own
 * slug may carry a number more. */
export function chapters(html) {
  const all = [...html.matchAll(/"url": "https:\/\/[^"/]+\/([\w-]+)\/", "city": "(?:[^"\\]|\\.)*", "city_name": ("(?:[^"\\]|\\.)*"), "country": "([^"]*)"/g)];
  if (!all.length) throw new Error("Missing Bevy chapter list");
  return new Map(all.filter(([, , , country]) => inSpain(country)).map(([, slug, city]) => [slug.replace(/-\d+$/, ""), { city: JSON.parse(city), slug }]));
}
export const sitemaps = (xml, today) => [...xml.matchAll(/<loc>([^<]*\/sitemap-events-(20\d\d-\d\d)[^<]*)<\/loc>/g)]
  .filter(([, , month]) => month >= today.slice(0, 7)).map(([, url]) => url);
export const links = (xml, slugs) => /<loc>/.test(xml) ? [...xml.matchAll(/<loc>([^<]*\/events\/details\/([\w-]+?)-presents-[^<]*)<\/loc>/g)]
  .filter(([, , group]) => slugs.some((slug) => group === slug || group.endsWith(`-${slug}`))).map(([, url]) => url) : missing();
const missing = () => { throw new Error("Missing Bevy event sitemap"); };

const UNKNOWN = /por determinar|por confirmar|\btb[acd]\b/i;
export function parse(html, host, places = new Map()) {
  const item = jsonLd(html).find((node) => node["@type"] === "Event");
  if (!item) throw new Error("Missing Bevy event data");
  if (/aplazad|cancelad|postponed|cancell?ed/i.test(item.name)) return null;
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? item.offers?.url;
  const group = /\/events\/details\/([\w-]+?)-presents-/.exec(url)?.[1] ?? "";
  const chapter = [...places].filter(([slug]) => group.endsWith(slug)).sort(([a], [b]) => b.length - a.length)[0]?.[1];
  const home = cityIn(chapter?.city ?? "");
  // Bevy writes "US" when the host typed the address by hand.
  const address = item.location?.address, town = cityIn(`${address?.addressLocality ?? ""} ${address?.streetAddress ?? ""}`);
  const location = address?.addressCountry === "US" && (town || home) ? { ...item.location, address: { ...address, addressCountry: "ES" } } : item.location;
  const site = textOf(html.match(/<meta property="og:site_name" content="([^"]*)"/)?.[1]) || HOSTS[host];
  const group_name = textOf(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]).split(` at ${site} `)[1];
  const organizer = !group_name ? HOSTS[host] : /\bGDG\b|\bGroup\b/.test(group_name) ? group_name : `${site} ${group_name}`;
  const event = fromLd({ ...item, location, url }, { source: "bevy", organizer, keywords: HOSTS[host], account: true });
  if (!event) return null;
  return { ...event, socials: chapter ? { website: `https://${host}/${chapter.slug}/` } : null, city: event.online ? null : town ?? home ?? event.city, region_hint: event.region_hint ?? home,
    venue: UNKNOWN.test(event.venue) ? null : event.venue, address: UNKNOWN.test(event.address) ? null : event.address };
}

async function site(http, host, now) {
  const text = async (url) => { const body = await http.text(url, { "accept-language": "es" }); await wait(EXTRA_WAIT); return body; };
  const places = chapters(await text(`https://${host}/chapters/`));
  if (!places.size) return [];
  const found = new Set();
  for (const url of sitemaps(await text(`https://${host}/sitemap.xml`), now.toISOString()))
    for (const link of links(await text(url), [...places.keys()])) found.add(link);
  if (!found.size) return [];
  return collect(host, [...found].slice(0, MAX_EVENTS), async (url, add) => add([parse(await text(url), host, places)].filter(Boolean)),
    { allowGone: true, warning: found.size > MAX_EVENTS ? `${host}: event limit reached` : undefined });
}

/** Different servers, so they are read side by side. */
export async function crawl(http, now = new Date(), previous) {
  const web = polite(http), hosts = Object.keys(HOSTS), today = now.toISOString().slice(0, 10);
  const results = await Promise.allSettled(hosts.map((host) => site(web, host, now)));
  const failed = results.flatMap((result, i) => (result.status === "rejected" ? [`${hosts[i]} ${result.reason?.message}`]
    : result.value.warning ? [result.value.warning] : []));
  if (results.every((result) => result.status === "rejected")) throw results[0].reason;
  // A site can answer with a chapter list or a sitemap that is well formed and
  // short. Losing every event it had since yesterday is a partial read.
  hosts.forEach((host, i) => {
    const had = (previous?.events ?? []).filter((e) => e.source === "bevy" && e.date > today && new URL(e.url).host === host).length;
    if (had > 1 && results[i].status === "fulfilled" && !(results[i].value.records ?? results[i].value).length)
      failed.push(`${host} lists none of the ${had} events it had`);
  });
  const records = results.flatMap((result) => result.value?.records ?? result.value ?? []);
  return failed.length ? { records, warning: `bevy: ${failed.join("; ")}` } : records;
}
