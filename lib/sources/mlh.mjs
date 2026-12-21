// MLH paginates upcoming and past events independently. The season's
// public HTML gives the next upcoming_page number beside each batch.
import { inSpain } from "../coverage.mjs";
import { pages } from "../pages.mjs";
import { publicUrl } from "../socials.mjs";

function listing(html, page) {
  const match = html.match(/<script\b[^>]*\bdata-page=["']app["'][^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error("mlh: no embedded page data");
  const { props, scrollProps } = JSON.parse(match[1]);
  const info = scrollProps?.upcomingEvents;
  if (!Array.isArray(props?.upcomingEvents) || (page && info?.currentPage != null && info.currentPage !== page))
    throw new Error("mlh: missing upcoming events");
  const events = props.upcomingEvents
    .filter((e) => e && !/^cancell?ed$/i.test(e.status) && (e.venueAddress?.country
      ? inSpain(e.venueAddress.country) : /(?:^|,\s*)(?:Spain|España)$/i.test(e.location ?? "")))
    .map((e) => ({
      source: "mlh", source_id: e.id, title: e.name, url: publicUrl(e.websiteUrl) ??
        (/^\/events\//.test(e.url) ? "https://www.mlh.com" + e.url : null),
      // The public date range uses calendar days. MLH's placeholder times
      // (01:11:11Z and 23:59:59Z) can move the last day into the next month.
      start: e.dateRange ? e.startsAt?.slice(0, 10) : e.startsAt,
      end: e.dateRange ? e.endsAt?.slice(0, 10) : e.endsAt,
      city: e.venueAddress?.city?.trim() ?? null, venue: null,
      online: e.formatType === "digital", organizer: e.organizationName ?? null, description: null,
      free: true, registration: null, fallback_type: "hackathon", trusted: true,
    }));
  return { events, more: info?.nextPage != null };
}
export const parse = (html) => listing(html).events;

// A season is named for the year it ends in and starts in July.
export const season = (now) => now.getUTCFullYear() + (now.getUTCMonth() >= 6 ? 1 : 0);
export function crawl(http, now = new Date()) {
  const base = "https://www.mlh.com/seasons/" + season(now) + "/events";
  return pages("mlh", async (page) => listing(await http.text(base + (page > 1 ? "?upcoming_page=" + page : "")), page));
}
