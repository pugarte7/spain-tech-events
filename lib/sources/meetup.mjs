// A Meetup group's own events page, server-rendered with its data. The search
// is not read: robots.txt closes it. Members (hosts, RSVP avatars) are never read.
import { inSpain, spanishClock } from "../coverage.mjs";
const REGISTRATION = { JOIN_OPEN: "open", JOIN_APPROVAL: "open", WAITLIST: "waitlist", FULL: "full", CLOSED: "closed", NOT_OPEN_YET: "not_open_yet" };

/** Use the actual venue or the home group's town. */
function record(e, group, venue, { trusted = false, source = "meetup" } = {}) {
  if (group.isPrivate || e.isPrivate) return null;
  const online = e.eventType === "ONLINE" || e.isOnline === true;
  const country = (!online && venue.country) || group.country;
  if (country ? !inSpain(country) : !spanishClock(group.timezone)) return null;
  const localGroup = !group.country || inSpain(group.country);
  const going = e.going?.totalCount ?? e.rsvps?.totalCount ?? null;
  const fee = e.feeSettings;
  return {
    source, source_id: e.id, title: e.title, url: e.eventUrl, start: e.dateTime, end: e.endTime ?? null,
    city: online ? null : venue.city || (localGroup && group.city) || null,
    region_hint: (!online && venue.state) || (localGroup && group.state) || null,
    country: country?.toLowerCase() || null, timezone: group.timezone ?? null,
    venue: online ? null : venue.name || null, address: online ? null : venue.address || null, online,
    organizer: group.name ?? null, description: e.description ?? null,
    free: !fee || fee.amount === 0, price_min: fee?.amount ?? null, currency: fee?.currency ?? null,
    registration: REGISTRATION[e.rsvpState] ?? null, approval: e.rsvpState === "JOIN_APPROVAL" ? true : null,
    capacity: e.maxTickets || null, attendees: going || null,
    spots_left: e.maxTickets && going != null ? Math.max(0, e.maxTickets - going) : null,
    fallback_type: "meetup", trusted,
  };
}
const listed = (e) => e?.title && e.dateTime && !/^cancell?ed$/i.test(e.status);

/** Only this public page's event and group records are used. */
export function pageState(html) {
  const match = html.match(/<script\b[^>]*\sid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error("meetup: no __NEXT_DATA__");
  const state = JSON.parse(match[1]).props?.pageProps?.__APOLLO_STATE__;
  if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("meetup: no group data");
  return state;
}

/** What the page says of its group: its name, its town and the day it last met. `gone` when Meetup has no such group. */
export function groupOf(html) {
  const state = pageState(html), root = Object.entries(state.ROOT_QUERY ?? {}).find(([key]) => key.startsWith("groupByUrlname"));
  if (!root) return null;
  if (root[1] === null) return { gone: true };
  const ref = root[1].__ref, group = state[ref];
  if (!group?.name) return null;
  const met = Object.entries(state).filter(([key, e]) => key.startsWith("Event:") && e.status === "PAST" && e.dateTime && e.group?.__ref === ref)
    .map(([, e]) => e.dateTime.slice(0, 10)).sort().at(-1);
  return { name: group.name, city: group.city ?? null, topics: (group.activeTopics ?? []).map((t) => state[t.__ref]?.name).filter(Boolean), ...(met && { last: met }) };
}

export function parse(html, options = {}) {
  const state = pageState(html);
  return Object.entries(state).filter(([key, e]) => key.startsWith("Event:") && listed(e))
    .map(([, e]) => record(e, state[e.group?.__ref] ?? e.group ?? {}, state[e.venue?.__ref] ?? e.venue ?? {}, options))
    .filter(Boolean);
}
