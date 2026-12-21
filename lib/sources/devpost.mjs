// Devpost's text search for Spain returns unrelated online results. Read
// the in-person directory instead, then check the location for Spain.
import { regionNamed, regionOf } from "../classify.mjs";
import { inSpain } from "../coverage.mjs";
import { pages } from "../pages.mjs";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const API = "https://devpost.com/api/hackathons?challenge_type[]=in-person&status[]=upcoming&status[]=open&per_page=40";

/** "Nov 21, 2026", "Sep 06 - 07, 2019", "Nov 01 - Dec 26, 2026", "Dec 20, 2026 - Jan 05, 2027". */
export function dates(text) {
  const parts = String(text ?? "").trim().split(/\s*[-–—]\s*/).map((p) => p.match(/^(?:([A-Za-z]{3}) )?(\d{1,2})(?:, (\d{4}))?$/));
  if (!parts.length || parts.length > 2 || parts.some((p) => !p)) return [null, null];
  const last = parts.at(-1), first = parts[0];
  const monthOf = (p) => MONTHS.indexOf((p[1] ?? first[1] ?? "").toLowerCase());
  const iso = (p) => {
    const month = monthOf(p), year = p[3] ?? Number(last[3]) - (month > monthOf(last) ? 1 : 0);
    return month < 0 || !year ? null : `${year}-${String(month + 1).padStart(2, "0")}-${p[2].padStart(2, "0")}`;
  };
  return [iso(first), iso(last)];
}

export function parse(payload) {
  if (!Array.isArray(payload?.hackathons)) throw new Error("devpost: no hackathon data");
  return payload.hackathons.flatMap((h) => {
    const location = h?.displayed_location?.location?.trim();
    if (!location || h.open_state === "ended" || h.id == null) return [];
    // A foreign address can name a Spanish city, e.g. Valencia, Venezuela.
    const parts = location.split(/\s*,\s*|\s+-\s+/);
    if (!inSpain(parts.at(-1)) && !/^(?:Madrid|Barcelona|Sevilla|Seville|Bilbao|Zaragoza|Málaga|A Coruña|Santiago de Compostela)$/i.test(location)) return [];
    const city = parts.find((p) => p.length > 2 && regionOf(p) && (!regionNamed(p) || /^(Madrid|Murcia)$/i.test(p)));
    const [start, end] = dates(h.submission_period_dates);
    return [{
      source: "devpost", source_id: String(h.id), title: h.title, url: h.url, start, end,
      city: city ?? null, place_text: location, venue: location, online: false,
      organizer: h.organization_name ?? null, description: (h.themes ?? []).map((t) => t.name).join(", ") || null,
      registration: h.invite_only ? "invite_only" : h.open_state === "open" ? "open" : null, attendees: h.registrations_count ?? null,
      fallback_type: "hackathon", trusted: true,
    }];
  });
}

export function crawl(http) {
  return pages("devpost", async (page) => {
    const result = await http.json(API + "&page=" + page);
    const events = parse(result);
    const { total_count: total, per_page: perPage } = result.meta ?? {};
    if (!Number.isInteger(total) || !(perPage > 0) || (!result.hackathons.length && total))
      throw new Error("devpost: invalid page");
    return { events, more: page * perPage < total };
  });
}
