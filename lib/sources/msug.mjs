// Microsoft User Groups Spain. The calendar exposes the session UID and time.
// Its daily view links to the original announcement, usually a Meetup event.
import { entries } from "../ical.mjs";
import { dayOf } from "../classify.mjs";
import { PLACES, plainWords } from "../../api/_classify.js";

const SITE = "https://www.microsoftusergroups.es";
const towns = PLACES.filter(([, , city]) => city).map(([name, , city]) => [name, city]);
towns.push(["madrid", "Madrid"], ["murcia", "Murcia"], ["ponferrada", "Ponferrada"]);

export function parse(ics) {
  return entries(ics).flatMap(({ field, start, end }) => {
    const id = field("UID")?.split("@")[0];
    const summary = field("SUMMARY");
    if (!id || !summary || !Number.isFinite(Date.parse(start))) return [];
    const organizer = summary.match(/ \(([^()]+)\)$/)?.[1] ?? null;
    const title = organizer ? summary.slice(0, -organizer.length - 3) : summary;
    const location = field("LOCATION"), description = field("DESCRIPTION");
    const online = /^online\b/i.test(location ?? "") || /\bonline\./i.test(description ?? "");
    const place = " " + plainWords([location, organizer].join(" ")) + " ";
    const city = online ? null : towns.find(([key]) => place.includes(" " + key + " "))?.[1] ?? null;
    const url = SITE + "/calendar?" + new URLSearchParams({ view: "day", date: dayOf(start), event: id, lang: "es" });
    return [{
      source: "msug", source_id: id, title, start, end, organizer, url, city, online,
      venue: online || /venue pending/i.test(location ?? "") ? null : location,
      keywords: description?.split("Temas: ")[1] ?? "", fallback_type: "meetup", trusted: true,
    }];
  });
}

export async function crawl(http, now = new Date()) {
  const from = new Date(+now - 86400000).toISOString(), to = new Date(+now + 365 * 86400000).toISOString();
  const records = parse(await http.text(SITE + "/api/calendar.ics?" + new URLSearchParams({ from, to })));
  for (const event of records.slice(0, 40)) {
    try {
      const html = await http.text(event.url);
      const original = html.match(/<a href="(https?:\/\/[^"]+)"[^>]*>Abrir página original<\/a>/i)?.[1];
      if (original && html.includes("/archive/" + encodeURIComponent(event.source_id) + "/"))
        event.register_url = original.replace(/&amp;/g, "&");
    } catch { /* The calendar itself remains usable. */ }
  }
  return records;
}
