// IEEE vTools: the sections, chapters and student branches of IEEE. Its public
// API has no country filter, but every upcoming event in the world fits in one
// answer, and its robots.txt asks for a minute between requests. The contact
// person and the speakers in the answer are never read.
import { polite } from "../polite.mjs";
const API = "https://events.vtools.ieee.org/RST/events/api/public/v8/events/list?limit=1000&sort=start-time&span=";
const SPAIN_SECTION = "R80023";
const INTERNAL = /committee meeting|\bexcom\b|general assembly|asamblea|junta directiva|elections?\b/i;
// Held with OWASP Madrid, which announces them under another title.
const ELSEWHERE = /\bOWASP\b/i;

export function parse(payload) {
  if (!Array.isArray(payload?.data) || !Array.isArray(payload.included)) throw new Error("Missing IEEE event calendar");
  const spain = payload.included.find((item) => item.type === "countries" && item.attributes?.abbreviation === "ES")?.id;
  return payload.data.flatMap(({ id, attributes: e, relationships }) => {
    const host = e["primary-host"] ?? {}, online = e.virtual === true || e["location-type"] === "virtual";
    const here = online ? host.section_spoids?.split(",").includes(SPAIN_SECTION) : spain && relationships?.country?.data?.id === spain;
    if (!here || e.cancelled || !e.publish || INTERNAL.test(e.title) || ELSEWHERE.test(e.title)) return [];
    return [{
      source: "ieee", source_id: id, title: e.title.replace(/^IEEE [\w ]{3,30}:\s+/, ""), url: e.link, register_url: e["registration-url"] || null,
      start: e["start-time"], end: e["end-time"], timezone: e["time-zone"]?.name, city: online ? null : e.city,
      venue: online ? null : e.building || null, address: online ? null : [e.address1, e["postal-code"]].filter(Boolean).join(", ") || null,
      lat: online ? null : e.latitude, lon: online ? null : e.longitude, online, organizer: /ieee/i.test(host.name) ? host.name : `IEEE ${host.name ?? "Spain"}`,
      description: e.description, keywords: `${e.keywords ?? ""} ingeniería`, free: null,
      registration: null, capacity: e["max-registrations"], trusted: true,
    }];
  });
}

export async function crawl(http, now = new Date()) {
  const payload = await polite(http).json(API + encodeURIComponent(now.toISOString().slice(0, 19) + "Z~"));
  const pages = payload.meta?.paging?.total_pages ?? 1, records = parse(payload);
  return pages > 1 ? { records, warning: `ieee: read 1 of ${pages} pages` } : records;
}
