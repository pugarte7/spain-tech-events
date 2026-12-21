// Bevy hosts the chapter sites of vendor communities, all with one API: Google
// Developer Groups (DevFests included), CNCF, Atlassian, Salesforce, MuleSoft
// and others. Each lists its published upcoming events worldwide; the ones of
// a chapter in Spain are kept. Signing up needs an account on that site.
import { collect, inSpain } from "../coverage.mjs";
const HOSTS = {
  "gdg.community.dev": "Google Developer Groups", "community.cncf.io": "CNCF", "ace.atlassian.com": "Atlassian Community",
  "trailblazercommunitygroups.com": "Salesforce Trailblazer Community", "meetups.mulesoft.com": "MuleSoft Meetups",
  "community.uipath.com": "UiPath Community", "usergroups.snowflake.com": "Snowflake User Groups",
  "usergroups.tableau.com": "Tableau User Groups",
};
const FIELDS = "id,title,chapter,start_date,end_date,url,description_short,event_type_title,audience_type";
const MAX_PAGES = 8;
// Chapter records sometimes name a campus or district in the city field.
const CITY = new Map([
  ["UCAM Catholic University of Murcia", "Murcia"], ["Nord de Palma District", "Palma"],
]);

export function parse(payload, host) {
  if (!Array.isArray(payload?.results)) throw new Error("bevy: missing results");
  return payload.results.filter((e) => inSpain(e?.chapter?.country) && e.url && e.start_date).map((e) => ({
    source: "bevy", source_id: `${host}:${e.id ?? e.url}`, title: e.title, url: e.url, start: e.start_date, end: e.end_date ?? null,
    city: CITY.get(e.chapter.city) ?? e.chapter.city ?? null, region_hint: e.chapter.state ?? null, venue: null, online: e.audience_type === "VIRTUAL",
    organizer: e.chapter.title ?? HOSTS[host], description: e.description_short ?? null, keywords: HOSTS[host],
    free: /free|gratis/i.test(e.event_type_title ?? "") ? true : /paid/i.test(e.event_type_title ?? "") ? false : null,
    registration: null, account: true, socials: e.chapter.url ? { website: e.chapter.url } : null, fallback_type: "meetup", trusted: true,
  }));
}

export async function crawl(http) {
  return collect("bevy", Object.keys(HOSTS), async (host, add) => {
    let url = `https://${host}/api/event/?status=Live&page_size=500&fields=${FIELDS}`;
    for (let page = 0; page < MAX_PAGES; page++) {
      const payload = await http.json(url);
      add(parse(payload, host));
      if (!payload.links?.next) return;
      const next = new URL(payload.links.next, url);
      if (next.origin !== `https://${host}` || next.href === url) throw new Error(`${host}: invalid next page`);
      url = next.href;
    }
    throw new Error(`${host}: page limit reached`);
  }, { separateHosts: true });
}
