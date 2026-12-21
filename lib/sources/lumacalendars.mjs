// Calendar feeds include events outside Luma's tech and AI categories.
// Start with the directory, recurring public calendars from earlier indexes
// and the previous crawl's community accounts. Never follow attendee profiles.
import { activeLinks, collect, directoryLinks } from "../coverage.mjs";
import { describe, readPages, record } from "./luma.mjs";

const RECURRING = [
  "claudecommunity", "MadridAIBuilders", "palermoAI", "ai_founders", "startup-oasis-barcelona", "bcntechies",
  "eworks", "shakersworks", "ai-show-and-tell-madrid", "Buzoku", "lewagonspain", "ai-safety-bcn", "ltuxmalaga",
  "spacexai-bilbao", "tetuanvalley",
];
const NOT_A_CALENDAR = new Set(["user", "event", "calendar", "discover", "home", "signin"]);

function calendarSlug(url) {
  const slug = /^https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\/([\w-][\w.-]*)\/?(?:[?#]|$)/i.exec(url)?.[1];
  return slug && !NOT_A_CALENDAR.has(slug.toLowerCase()) ? slug : null;
}

export const slugs = (directory) => activeLinks(directory, calendarSlug);

export async function crawl(http, now, previous) {
  const found = (previous?.events ?? []).map((e) => calendarSlug(e.socials?.luma));
  const { links, warning } = await directoryLinks(http, slugs, { recurring: RECURRING, discovered: found, limit: 30, now, previous });
  const result = await collect("luma calendars", links, async (slug, add) => {
    const { kind, data } = await http.json(`https://api.lu.ma/url?url=${encodeURIComponent(slug)}`);
    if (kind === "event" && data?.event) return add([record(data)].filter(Boolean));
    const calendar = data?.calendar;
    if (kind !== "calendar" || !calendar?.api_id) throw new Error("luma: missing calendar");
    if (calendar.is_personal || calendar.personal_user_api_id) return add([]);
    const url = `https://api.lu.ma/calendar/get-items?calendar_api_id=${encodeURIComponent(calendar.api_id)}&period=future`;
    await readPages(http, url, 3, add, calendar);
  }, { allowGone: true, warning });
  return describe(http, result);
}
