// Luma's own iCal subscriptions, the ones behind "Add iCal Subscription" on
// every calendar and city page (https://help.luma.com/p/ical-syncing). Its
// terms allow only "publicly supported interfaces", so nothing here asks the
// API that its site uses. A feed has the title, the times, the place and the
// link, but no price, places left, sign-up state or number of guests.
import calendars from "../../data/luma-calendars.json" with { type: "json" };
import { nearestTown } from "../../api/_municipalities.js";
import { isTech } from "../classify.mjs";
import { activeLinks, collect, directoryLinks, hubAt, inSpain } from "../coverage.mjs";
import { entries } from "../ical.mjs";

const FEED = "https://api.lu.ma/ics/get?entity=";
/** Luma has a city page for these two only. */
export const CITIES = ["discplace-03jiEcS4mvwJuDa", "discplace-WcS4REeayDPXV4n"];
export const CALENDARS = calendars;
/** A feed holds the whole calendar: what is no longer there was taken down. */
export const complete = true;
const NOT_A_CALENDAR = new Set(["user", "event", "calendar", "discover", "home", "signin"]);

/** Where an entry takes place. The last line of its address is "Bilbao, Spain",
 * or "Madrid, Comunidad de Madrid" with the country on a line of its own. */
function placeOf(field) {
  const lines = field("DESCRIPTION")?.match(/(?:^|\n)Address:\n([\s\S]*?)(?:\n\n|$)/)?.[1].split("\n").map((line) => line.trim());
  if (!lines) return { nowhere: true };
  const [lat, lon] = field("GEO")?.split(";").map(Number) ?? [];
  const point = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  const near = point && nearestTown(point);
  if (/^Check event page for more details/.test(lines[0])) {
    // Guests alone see the address. The point is only near it: enough for the
    // region, and for the city when it falls in the middle of a big one.
    return near?.km < 15 ? { spain: true, city: hubAt(point), region_hint: near.region } : {};
  }
  const parts = lines.at(-1).split(",").map((part) => part.trim());
  const town = parts.length > 1 ? parts : [...(lines.at(-2)?.split(",") ?? []), ...parts];
  if (!inSpain(town.at(-1))) return {};
  return { spain: true, city: town.length > 1 ? town[0].trim() : null, region_hint: near?.region ?? null,
    venue: lines[0], address: field("LOCATION"), ...point };
}

/** What the host wrote, without Luma's own lines or the names of the hosts. */
const words = (text) => text.replace(/^Get up-to-date information at:.*\n*/, "").replace(/^Address:\n[\s\S]*?(?:\n\n|$)/, "")
  .replace(/(?:^|\n+)Hosted by [^\n]*\s*$/, "").trim() || null;

/** `calendar` is who publishes the feed: { slug, name, links }. A city page, or
 * a person's own calendar, has none, and then the event has no organiser. */
export function parse(ics, calendar, now = new Date()) {
  const all = entries(ics).map((entry) => ({ ...entry, id: entry.field("UID")?.match(/^(evt-\w+)@/)?.[1],
    url: entry.field("DESCRIPTION")?.match(/^Get up-to-date information at: (https:\/\/luma\.com\/[\w.-]+)/)?.[1], place: placeOf(entry.field) }))
    // Anything else on a calendar is a link to an event published elsewhere.
    .filter((entry) => entry.id && entry.url);
  // A feed never says where the audience of an online event is. One counts
  // when the calendar holds its meetings in Spain, and not abroad.
  const placed = all.filter((entry) => !entry.place.nowhere);
  const local = calendar && placed.filter((entry) => entry.place.spain).length > placed.length / 2;
  // A calendar's feed goes back to its first event.
  const yesterday = now.getTime() - 86_400_000;
  return all.flatMap(({ field, id, url, start, end, place: { spain, nowhere, ...where } }) => {
    if (!(Date.parse(end ?? start) >= yesterday) || (!spain && !(nowhere && local))) return [];
    // A closing date months away is a slip in the form ("one day", from February to December).
    const over = Date.parse(end) - Date.parse(start) > 31 * 86_400_000;
    return [{
      source: "luma", source_id: id, title: field("SUMMARY"), url, start, end: over ? null : end, ...where, online: Boolean(nowhere),
      organizer: calendar?.name ?? null, description: words(field("DESCRIPTION")),
      socials: calendar ? [...(calendar.links ?? []), ...(calendar.slug ? [`https://luma.com/${calendar.slug}`] : [])] : null,
    }];
  });
}

function calendarSlug(url) {
  const slug = /^https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\/([\w-][\w.-]*)\/?(?:[?#]|$)/i.exec(url)?.[1];
  return slug && !NOT_A_CALENDAR.has(slug.toLowerCase()) ? slug : null;
}
export const slugs = (directory) => activeLinks(directory, calendarSlug);

/** The page where a visitor would press "Add iCal Subscription", for a calendar we do not have yet. */
export function calendarOn(html) {
  const data = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const found = data && JSON.parse(data)?.props?.pageProps?.initialData?.data?.calendar;
  if (!found?.api_id) throw new Error("luma: missing calendar");
  return { id: found.api_id, slug: found.slug, name: found.name, person: Boolean(found.is_personal || found.personal_user_api_id) };
}

/** The calendars of the communities: the list, and any new one that the
 * directory or an earlier index links. A person's own calendar is not followed. */
export async function crawl(http, now, previous) {
  const known = new Set(CALENDARS.map(({ slug }) => slug?.toLowerCase()));
  const found = (previous?.events ?? []).map((e) => calendarSlug(e.socials?.luma));
  const { links, warning } = await directoryLinks(http, slugs, { recurring: [], discovered: found, limit: 30, now, previous });
  const added = links.filter((slug) => !known.has(slug.toLowerCase()));
  // An event can be on two calendars. The first one read names it, so those
  // that say tech go first: the filter reads the organiser when a title is vague.
  const list = [...CALENDARS].sort((a, b) => isTech(b.name) - isTech(a.name));
  return collect("luma", [...list, ...added], async (target, add) => {
    const calendar = typeof target === "string" ? calendarOn(await http.text(`https://luma.com/${target}`)) : target;
    add(calendar.person ? [] : parse(await http.text(`${FEED}calendar&id=${calendar.id}`), calendar, now));
  }, { allowGone: true, warning });
}

/** Everything on in Madrid and Barcelona, runs and dinners included: here the title has to say tech. */
export const nearby = (http, now) => collect("luma cities", CITIES, async (id, add) =>
  add(parse(await http.text(`${FEED}discover&id=${id}`), null, now).filter((event) => isTech(event.title))));
