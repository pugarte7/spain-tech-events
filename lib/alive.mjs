// Which groups are still going. The directory lists many that stopped years ago, so each
// one gets the day it last met: from its Meetup page, which the crawl reads anyway, or from
// an event of an earlier index. One that Meetup no longer has leaves the list.
import { canonicalCity, dayOf, norm, regionOf, topicsOf } from "./classify.mjs";
import { groupName } from "./sources/communities.mjs";
import { communityId, places } from "./socials.mjs";

// Active groups that the directory lacks, looked at by hand on 28 December 2026. Their
// events are read in lib/sources/meetupextra.mjs, and here they are listed between two events too.
export const LISTED = ["alicante-frontend", "aws-bilbao", "bcnrust", "gdg-marbella", "grafana-and-friends-madrid", "iotbarcelona", "leanagilebarcelona",
  "madrid-devops", "madrust", "producttank-barcelona", "reactjs-barcelona", "swiftbarcelona"];
// Its Meetup is gone and only a wiki page of 2019 is left.
const CLOSED = new Set(["https://wiki.osgeo.org/wiki/Category:Geoinquietos_Sevilla"]);
// The directory gives another group's page.
const RIGHT = new Map([["https://gdg.community.dev/gdg-valencia/", "https://www.meetup.com/gdgvalencia/"], ["https://wpigualada.com/", "https://www.meetup.com/igualada-wordpress-meetup/"]]);

/** The directory with its known mistakes put right. */
export const corrected = (communities) => communities.filter((c) => !CLOSED.has(c.url))
  .map((c) => (RIGHT.has(c.url) ? { ...c, socials: { ...c.socials, meetup: RIGHT.get(c.url) } } : c));

const meetupOf = (c) => groupName(c.socials?.meetup ?? "") ?? groupName(c.url);
const later = (...days) => days.filter(Boolean).sort().at(-1);

/** The groups of LISTED that are not among `communities`: as their page says today, or as they were. */
export function listedGroups(communities, groups, previous = []) {
  const known = new Set(communities.map(meetupOf));
  return LISTED.filter((slug) => !known.has(slug)).flatMap((slug) => {
    const url = `https://www.meetup.com/${slug}/`, id = communityId("meetup", url), group = groups[slug], before = previous.find((c) => c.id === id);
    if (group?.gone || !(group ?? before)) return [];
    if (!group) return [before];
    const city = canonicalCity(group.city), region = regionOf(city);
    return [{ id, name: group.name, url, source: "meetup", socials: { meetup: url }, type: "tech-meetup", format: "unknown",
      ...places(city ? [city] : [], region ? [region] : []), topics: topicsOf([group.name, ...group.topics].join(". ")), tags: [] }];
  });
}

/** Puts in each community the day it last met, and leaves out the ones that are gone and have no event ahead. `groups` is what Meetup
 * said today, by the name in its address, and `gone` the ones it did not have the last time they were asked for. */
export function withLastMeeting(communities, { groups = {}, gone = [], events = [], pastEvents = [], previous = [], today }) {
  const missing = new Set([...gone.filter((slug) => !groups[slug]), ...Object.keys(groups).filter((slug) => groups[slug].gone)]);
  const before = new Map(previous.map((c) => [c.id, c.last_event])), ahead = new Set(events.map((e) => e.community_id)), met = new Map();
  for (const e of pastEvents) {
    const day = dayOf(e.end ?? e.date);
    if (e.community_id && day < today) met.set(e.community_id, later(day, met.get(e.community_id)));
  }
  const alive = communities.flatMap((c) => {
    const slug = meetupOf(c), last_event = later(before.get(c.id), met.get(c.id), groups[slug]?.last);
    const dated = last_event ? { ...c, last_event } : c;
    if (!missing.has(slug)) return [dated];
    const { meetup, ...socials } = c.socials ?? {};
    if (groupName(c.url) !== slug) return [{ ...dated, socials }];
    // Its own site or its calendar can take the place of the page that is gone. An account on a network says little.
    const url = socials.website ?? socials.luma;
    return url ? [{ ...dated, url, socials }] : ahead.has(c.id) ? [dated] : [];
  });
  return { communities: alive, gone: [...missing].sort() };
}
