// The public city listings feature just one occurrence per series. Read the
// calendars of newly discovered groups as well, even with no global API.
import { collect, inSpain, searches } from "../coverage.mjs";
import { groupName, targets } from "./communities.mjs";
import { CATEGORY, pageState, parse } from "./meetup.mjs";

const CITIES = [...new Set(searches().map(({city}) => city))];
const EXTRA_GROUPS = 100;

export function cityGroups(html) {
  const groups = new Set();
  for (const [key, g] of Object.entries(pageState(html))) {
    if (!key.startsWith("Group:") || !inSpain(g?.country) || g.isPrivate || g.status === "CLOSED") continue;
    const slug = groupName(g.link);
    if (slug) groups.add(slug);
  }
  return [...groups];
}

export async function crawl(http, now = new Date(), previous, cities = CITIES) {
  const known = new Set((await targets(http, now, previous)).links);
  const pending = new Set();
  const pages = cities.flatMap(city => ["GROUPS","EVENTS"].map(source =>
    `https://www.meetup.com/find/?location=es--${encodeURIComponent(city)}&source=${source}&categoryId=${CATEGORY}`));
  const result = await collect("meetup cities", pages, async (url, add) => {
    const html = await http.text(url);
    if (url.includes("source=GROUPS")) {
      for (const slug of cityGroups(html)) if (!known.has(slug)) pending.add(slug);
      add([]);
    } else add(parse(html));
  }, { allowGone: true });
  if (result.stopped || !pending.size) return result;
  const groups = [...pending].sort();
  const start = Math.floor(now.getTime() / 86400000) * EXTRA_GROUPS % groups.length;
  const batch = [...groups.slice(start), ...groups.slice(0,start)].slice(0,EXTRA_GROUPS);
  const records = result.records ?? result;
  try {
    const extra = await collect("new meetup groups", batch, async (name, add) => {
      add(parse(await http.text(`https://www.meetup.com/${name}/events/`)));
    }, { allowGone:true, warning:result.warning });
    const byId = new Map([...records, ...(extra.records ?? extra)].map(e => [e.source_id, e]));
    const combined = [...byId.values()];
    return extra.warning ? { records:combined, warning:extra.warning } : combined;
  } catch (error) {
    return { records, warning:`new meetup groups: ${error.message}` };
  }
}
