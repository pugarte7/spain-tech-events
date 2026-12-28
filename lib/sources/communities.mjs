// The group's events page stays useful even when Meetup search is unavailable.
// Include directory groups (CC0), recurring groups seen in earlier Spain
// indexes but missing from that directory, and newly discovered event links.
import { activeLinks, collect, directoryLinks } from "../coverage.mjs";
import { groupOf, parse as meetupEvents } from "./meetup.mjs";

const RECURRING = [
  "woman-in-technogy-barcelona", "google-developer-group-lleida", "barcelona-code-school", "platform-engineers-barcelona",
  "ac-mad", "ai-tinkerers-valencia", "lfdt-madrid", "lewagonbarcelona", "microsoft-speakers-hub-en-espanol",
  "gdgmadrid", "ai-performance-engineering-meetup-madrid", "lfdt-barcelona", "lfdt-sevilla", "lfdt-galicia",
  "barcelonatechiez", "madrid-ai-developers-group", "madrid-machine-learning-meetup", "oracle-developer-meetup-spain",
  "silicondrinkaboutsevilla", "ai-talks-mallorca", "ux-hub-barcelona", "bilbao-programming-group", "sirviendo-codigo",
];
const NOT_A_GROUP = new Set(["pro", "topics", "find", "cities", "es", "es-es", "en", "en-us", "home", "members", "apps", "events"]);

export function groupName(url) {
  const match = /^https?:\/\/(?:www\.)?meetup\.com\/(?:(?:[a-z]{2}-[a-z]{2}|es|en)\/)?([\w-]+)(?:[/?#]|$)/i.exec(url);
  const name = match?.[1].toLowerCase();
  return name && !NOT_A_GROUP.has(name) ? name : null;
}

export const groups = (directory) => activeLinks(directory, groupName);

export async function targets(http, now, previous) {
  const found = (previous?.events ?? []).flatMap((e) =>
    [e.url, e.register_url, ...(e.also ?? []), e.socials?.meetup].map(groupName));
  return directoryLinks(http, groups, { recurring: RECURRING, discovered: found, limit: 40, now, previous });
}

export async function crawl(http, now, previous) {
  const { links, warning } = await targets(http, now, previous), groups = {};
  const read = await collect("meetup groups", links, async (name, add) => {
    const html = await http.text(`https://www.meetup.com/${name}/events/`), group = groupOf(html);
    if (group) groups[name] = group;
    add(meetupEvents(html));
  }, { allowGone: true, warning });
  return { ...(Array.isArray(read) ? { records: read } : read), groups };
}
