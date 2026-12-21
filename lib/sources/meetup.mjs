// Meetup, two ways. Its event search, through the GraphQL endpoint its own
// site calls (no login): the technology category around each city.
// The search page itself only renders the first results, a different sample
// each day. And a group's own events page, server-rendered with its data
// (communities.mjs). Members (hosts, RSVP avatars) are never read.
import { collect, inSpain, searches, spanishClock } from "../coverage.mjs";
const API = "https://www.meetup.com/gql2";
// Always inside the technology category (546): a bare keyword search matches
// any group's boilerplate, hiking clubs included. Within it the words barely
// matter, each returns nearly the whole category. Still not trusted as
// tech-only: Meetup files breathwork sessions and coworking days there.
export const CATEGORY = "546";
const PAGE = 100, MAX_PAGES = 5;
const QUERY = `query($filter: EventSearchFilter!, $first: Int, $after: String) {
  eventSearch(filter: $filter, first: $first, after: $after) {
    pageInfo { endCursor hasNextPage }
    edges { node { id title dateTime endTime eventUrl description eventType status rsvpState maxTickets
      going { totalCount } feeSettings { amount currency }
      group { name city state country timezone } venue { name address city state country } } }
  }
}`;
const REGISTRATION = { JOIN_OPEN: "open", JOIN_APPROVAL: "open", WAITLIST: "waitlist", FULL: "full", CLOSED: "closed", NOT_OPEN_YET: "not_open_yet" };

/** Searches overlap and reach across borders. Use the actual venue or home
 * group, never infer a city from the centre of a search circle. */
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

export function parse(html, options = {}) {
  const state = pageState(html);
  return Object.entries(state).filter(([key, e]) => key.startsWith("Event:") && listed(e))
    .map(([, e]) => record(e, state[e.group?.__ref] ?? e.group ?? {}, state[e.venue?.__ref] ?? e.venue ?? {}, options))
    .filter(Boolean);
}

/** One page of a search answer as records. */
export function found(payload) {
  if (payload?.errors?.length) throw new Error(`meetup: ${payload.errors[0].message}`);
  const edges = payload?.data?.eventSearch?.edges;
  if (!Array.isArray(edges)) throw new Error("meetup: missing search results");
  return edges.map((edge) => edge?.node).filter(listed)
    .map((e) => record(e, e.group ?? {}, e.venue ?? {})).filter(Boolean);
}

export async function crawl(http) {
  return collect("meetup", searches("AI", MAX_PAGES), async ({ lat, lon, query, pages }, add) => {
    let after = null;
    for (let page = 0; page < pages; page++) {
      const filter = { query, topicCategoryId: CATEGORY, lat, lon };
      const payload = await http.json(API, {}, { query: QUERY, variables: { filter, first: PAGE, after } });
      add(found(payload));
      const info = payload.data.eventSearch.pageInfo;
      if (!info?.hasNextPage) return;
      if (!info.endCursor || after === info.endCursor) throw new Error("meetup: invalid next cursor");
      after = info.endCursor;
    }
    throw new Error("meetup: page limit reached");
  });
}
