// Where to follow whoever organises an event: the community's own accounts,
// never a person's. Two places know them. The source itself (a Luma calendar's
// handles, the channel a post came from), and Community Builders' directory,
// which lists every account of 600+ Spanish tech communities: an event is
// matched to its community by the organiser's name or by a link they share
// (the Meetup group, the Luma calendar, the conference's site).
import { createHash } from "node:crypto";
import { REGIONS, canonicalCity, norm, regionIn, regionNamed, regionOf, topicsOf } from "./classify.mjs";

// Network by host. A link to anything else is the community's website.
const NETWORKS = [
  ["x", /^(twitter|x)\.com$/], ["linkedin", /(^|\.)linkedin\.com$/], ["instagram", /^instagram\.com$/],
  ["youtube", /^(youtube\.com|youtu\.be)$/], ["telegram", /^(t|telegram|tg)\.me$/], ["github", /^github\.com$/],
  ["bluesky", /^bsky\.app$/], ["mastodon", /^(mastodon\.[a-z]+|fosstodon\.org|infosec\.exchange|hachyderm\.io|mas\.to|floss\.social)$/],
  ["discord", /^discord\.(gg|com)$/], ["twitch", /^twitch\.tv$/], ["tiktok", /^tiktok\.com$/], ["facebook", /^facebook\.com$/],
  ["meetup", /^meetup\.com$/], ["luma", /^(lu\.ma|luma\.com)$/], ["whatsapp", /^chat\.whatsapp\.com$/],
];
// Not an account to follow: link hubs, archives, encyclopedias, ticketing.
const SKIP = /^(linktr\.ee|web\.archive\.org|[a-z]+\.wikipedia\.org|eventbrite\.[a-z.]+|docs\.google\.com|forms\.gle|bit\.ly|goo\.gl|maps\.app\.goo\.gl|groups\.google\.com|eventos\.wiki|saraos\.tech)$/;
// A person's profile, not a community's.
const PERSONAL = /linkedin\.com\/(?:in|pub)\/|(?:^|\/\/)(?:www\.)?(?:telegram|t)\.me\/(?:\+|joinchat\/)|(?:^|\/\/)wa\.me\/\d/i;
export const NETWORK_NAMES = [...NETWORKS.map(([name]) => name), "website"];

/** A public HTTP(S) link, with no embedded credentials. */
export function publicUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return value.trim();
  } catch { return null; }
}

const hostOf = (url) => { try { return new URL(url).host.toLowerCase().replace(/^www\./, "").replace(/^[a-z]{2}\.linkedin/, "linkedin"); } catch { return null; } };
/** The network a link belongs to, "website" for a site of its own, null for one not worth keeping. */
export function networkOf(url) {
  const host = hostOf(publicUrl(url));
  if (!host || SKIP.test(host) || PERSONAL.test(url)) return null;
  return NETWORKS.find(([, re]) => re.test(host))?.[0] ?? "website";
}

/** Links as { network: url }, the first of each network kept. */
export function socialsOf(urls) {
  const out = {};
  for (const url of urls) {
    const network = typeof url === "string" && /^https?:\/\//.test(url) ? networkOf(url) : null;
    if (network && !out[network]) out[network] = url.replace(/[?#].*$/, "");
  }
  return Object.keys(out).length ? out : null;
}

/** A Luma calendar's own accounts; a personal calendar is a person, so none. */
export function lumaSocials(calendar) {
  if (!calendar || calendar.is_personal || calendar.personal_user_api_id) return null;
  const handle = (base, value) => (value ? `${base}${String(value).replace(/^[@/]+/, "")}` : null);
  return socialsOf([
    calendar.website, handle("https://x.com/", calendar.twitter_handle), handle("https://www.instagram.com/", calendar.instagram_handle),
    calendar.linkedin_handle ? `https://www.linkedin.com/${String(calendar.linkedin_handle).replace(/^\/+/, "")}` : null,
    handle("https://www.youtube.com/@", calendar.youtube_handle), handle("https://www.tiktok.com/@", calendar.tiktok_handle),
    calendar.slug ? `https://luma.com/${calendar.slug}` : null,
  ].filter(Boolean));
}

const squash = (s) => norm(s).replace(/^google developer groups?\b/, "gdg").replace(/[^a-z0-9]/g, "");

// Old records have a location string. The directory now gives one or more
// { name, latLon } entries. A province often encloses the town in parentheses.
const locations = (c) => (Array.isArray(c.locations) && c.locations.length ? c.locations : [{ name: c.location, latLon: c.latLon }])
  .map((l) => typeof l === "string" ? { name: l } : l).filter((l) => typeof l?.name === "string" && l.name.trim());
const unique = (values) => [...new Set(values.filter(Boolean))];
const UNPLACED = /^(?:españa|spain|es|online|n\/a|itinerante|virtual)$/i;
function geography(community) {
  const cities = [], regions = [];
  for (const { name } of locations(community)) {
    const parts = name.split(",").map((s) => s.trim()).filter((s) => s && !UNPLACED.test(s));
    // "Vigo, Galicia" is one place. Some old entries contain whole lists of cities.
    const names = parts.length > 2 ? parts : parts.slice(0, 1);
    for (const value of names) {
      const region = regionOf(canonicalCity(value)) ?? regionIn(value) ?? (parts.length === 2 ? regionOf(parts[1]) : null);
      if (!region) continue;
      regions.push(region);
      const [province, town] = value.split(/\s*\(([^)]+)\)/);
      const city = town && !regionNamed(town) ? town : province.replace(/\s+y resto de España|\s+La Rioja$/i, "");
      if (!regionNamed(city) || /^(madrid|murcia)$/i.test(city)) cities.push(...city.split("/").map(canonicalCity));
    }
  }
  return { cities: unique(cities), regions: unique(regions) };
}

/** Do not assign a multi-city community's events to its first chapter. */
export function singleLocation(community) {
  const places = locations(community);
  const { cities } = geography(community);
  return places.length === 1 && cities.length === 1
    ? { location: cities[0], latLon: places[0].latLon ?? null }
    : { location: null, latLon: null };
}

/** Public accounts only. Directory contacts, archived links, thumbnails and
 * signup forms are neither community profiles nor organiser identifiers. */
export function directoryRows(data) {
  const rows = Array.isArray(data) ? data : Object.values(data ?? {}).find(Array.isArray);
  if (!rows) throw new Error("Unrecognised community directory");
  return rows.filter((c) => c?.status === "active" && typeof c.name === "string" && c.name.trim()).map((c) => {
    const urls = Object.values(c.urls ?? {}).filter((u) => u && !/^(?:cfp|collaborate|mailingList|rss)$/.test(u.kind))
      .map((u) => ({ url: typeof u === "string" ? u : u.url, kind: u.kind }))
      .filter((u) => u.kind === "ote" ? publicUrl(u.url) && !PERSONAL.test(u.url) : networkOf(u.url));
    return {
      name: c.name.trim(), status: c.status, communityType: c.communityType, eventFormat: c.eventFormat,
      communityUrl: publicUrl(c.communityUrl) && !PERSONAL.test(c.communityUrl) && hostOf(c.communityUrl) !== "web.archive.org"
        ? c.communityUrl : null,
      locations: locations(c), ...singleLocation(c), country: c.country,
      urls, topics: c.topics, tags: Array.isArray(c.tags) ? c.tags : [], shortDescription: c.shortDescription,
    };
  });
}

// Row numbers change when the directory inserts another community.
function communityId(source, url) {
  const key = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")
    .replace(/^meetup\.com\/[a-z]{2}-[a-z]{2}\//i, "meetup.com/");
  return source + "-" + createHash("sha256").update(key).digest("hex").slice(0, 12);
}

function places(cities, regions) {
  const region = regions.length === 1 ? regions[0] : null;
  return { cities, regions, city: cities.length === 1 ? cities[0] : null, region, region_name: REGIONS[region] ?? null };
}

/** Public directory entries, independent of whether the group has a next date. */
export function publicCommunities(rows) {
  const entries = new Map();
  for (const c of rows) {
    const name = c.name.replace(/\s+/g, " ").replace(/^[/#]+/, "").trim();
    const { cities, regions } = geography(c);
    if (c.country && !/^(es|esp|spain|espana)$/.test(norm(c.country))) continue;
    if (!regions.length && c.locations.some((l) => !UNPLACED.test(l.name.trim()))) continue;
    const socials = socialsOf([c.communityUrl, ...c.urls.filter((u) => u.kind !== "ote").map((u) => u.url)]) ?? {};
    const url = c.communityUrl?.replace(/[?#].*$/, "") || Object.values(socials)[0];
    if (!name || !url) continue;
    const id = communityId("cb", url);
    const tags = unique(c.tags.filter((t) => typeof t === "string"));
    const description = String(c.shortDescription ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const topics = topicsOf([name, c.topics, ...tags, description].join(" ").replace(/-/g, " "));
    entries.set(id, {
      id, name, url, source: "communitybuilders", socials, ...places(cities, regions),
      type: c.communityType, format: c.eventFormat, topics, tags,
      ...(description && !/\S+@\S+\.\S+|\d{9,}/.test(description) ? { description: description.slice(0, 360) } : {}),
    });
  }
  return [...entries.values()];
}

/** What identifies a community in a link: "meetup:madrid-jug", "luma:claudecommunity", "site:lechazoconf.com". */
export function linkKeys(url) {
  const host = hostOf(url);
  if (!host) return [];
  const parts = (() => { try { return new URL(url).pathname.split("/").filter(Boolean); } catch { return []; } })();
  const first = parts[host === "meetup.com" && /^[a-z]{2}-[a-z]{2}$/i.test(parts[0]) ? 1 : 0]?.toLowerCase();
  const network = NETWORKS.find(([, re]) => re.test(host))?.[0];
  if (network === "meetup" || network === "luma" || network === "telegram" || network === "x") return first ? [`${network}:${first}`] : [];
  if (host === "saraos.tech" && first?.startsWith("@")) return [`saraos:${first}`];
  if (BEVY.test(host)) return first && first !== "events" ? [`bevy:${host}/${first}`] : [];
  return network || SKIP.test(host) ? [] : [`site:${host}`];
}

/** The directory as a lookup from a community's name or link to its accounts. */
export function communityIndex(directory) {
  return indexCommunities(publicCommunities(directoryRows(directory)));
}

/** Rebuild the same lookup from a previous snapshot if the directory fails. */
export function indexCommunities(list) {
  const index = new Map();
  // A host several communities give as their site is a platform they share, not anyone's own.
  const sites = new Map();
  for (const community of list) for (const key of linkKeys(community.url)) sites.set(key, (sites.get(key) ?? 0) + 1);
  // A community's name and its own address say whose event it is before a link
  // it merely lists does: HackBarna links the Meetup of AI Engineers Barcelona,
  // which is a community of its own. So own keys first, listed accounts after.
  const listed = [];
  for (const entry of list) {
    const name = squash(entry.name);
    // A two-letter name is not a name to match on.
    const own = linkKeys(entry.url).filter((key) => !key.startsWith("site:") || sites.get(key) === 1);
    const accounts = Object.values(entry.socials ?? {}).flatMap(linkKeys).filter((key) => !key.startsWith("site:"));
    for (const key of [name.length >= 5 ? `name:${name}` : null, ...own].filter(Boolean))
      index.set(key, index.has(key) ? null : entry);
    listed.push([accounts, entry]);
  }
  for (const [accounts, entry] of listed) for (const key of accounts) if (!index.has(key)) index.set(key, entry);
  return index;
}

/** The community an event belongs to, by a link it shares or its organiser's name. */
export function communityOf(event, index, linksOnly = false) {
  const named = !linksOnly && index.get(`name:${squash(event.organizer)}`);
  if (named) return named;
  for (const url of [event.url, event.register_url, ...(event.also ?? []), ...Object.values(event.socials ?? {})])
    for (const key of linkKeys(url ?? "")) if (index.get(key)) return index.get(key);
  return null;
}

const BEVY = /^(?:gdg\.community\.dev|community\.cncf\.io|meetups\.mulesoft\.com|ace\.atlassian\.com|trailblazercommunitygroups\.com|community\.uipath\.com|usergroups\.(?:snowflake|tableau)\.com)$/;

// Only platforms with an explicit public group, calendar or chapter. An
// organiser name or a ticket URL alone is never evidence of a community.
function groupLink(e) {
  if (e.source === "meetup") {
    const slug = e.url.match(/^https?:\/\/(?:www\.)?meetup\.com\/(?:[a-z]{2}-[a-z]{2}\/)?([\w-]+)\/events\/[\w-]+/i)?.[1];
    if (slug && !/^(?:members|pro|events|find)$/i.test(slug)) return ["meetup", `https://www.meetup.com/${slug.toLowerCase()}/`];
  }
  // lumaSocials has already excluded personal calendars and hosts.
  if (e.source === "luma" && /^https:\/\/luma\.com\/[\w-][\w.-]*\/?$/.test(e.socials?.luma)) return ["luma", e.socials.luma];
  if (e.source === "bevy" && BEVY.test(hostOf(e.url)) && hostOf(e.url) === hostOf(e.socials?.website)
      && linkKeys(e.socials.website).length && !regionOf(e.organizer)) return ["website", e.socials.website];
  return null;
}

/** Read these before dedupe so the identity always comes from the platform,
 * even if a different feed wins precedence for the event itself. */
export function platformCommunities(events) {
  const groups = new Map();
  for (const e of events) {
    const name = typeof e.organizer === "string" && e.organizer.trim();
    if (!name || /@|https?:|^(?:personal|private event|unknown|n\/a)$/i.test(name)) continue;
    const link = groupLink(e);
    if (!link) continue;
    const [network, url] = link, id = communityId(e.source, url);
    const group = groups.get(id) ?? { id, name, url, source: e.source, socials: { [network]: url },
      type: "tech-meetup", format: "unknown", ...places([], []), topics: [], tags: [] };
    if (!e.online) Object.assign(group, places(unique([...group.cities, e.city]), unique([...group.regions, e.region])));
    group.topics = unique([...group.topics, ...e.topics]);
    groups.set(id, group);
  }
  // Two platforms listing exactly the same group in the same city. Keep
  // Meetup's stable group URL when a Luma calendar is also available.
  const byPlace = new Map();
  for (const group of [...groups.values()].sort((a, b) => a.source.localeCompare(b.source))) {
    if (!group.city || squash(group.name).length < 5) continue;
    const key = squash(group.name) + "/" + norm(group.city);
    const existing = byPlace.get(key);
    byPlace.set(key, group);
    if (!existing || existing.source === group.source) continue;
    group.socials = { ...existing.socials, ...group.socials };
    group.topics = unique([...existing.topics, ...group.topics]);
    groups.delete(existing.id);
  }
  return groups;
}

/** Always prefer the directory. Additional public groups stay only while
 * there is a linked event, including retained listings during a failure. */
export function linkCommunities(events, directory, platforms, previous = []) {
  const lookup = indexCommunities(directory);
  for (const c of previous) {
    if (!c.source || c.source === "communitybuilders" || platforms.has(c.id)) continue;
    if (![...platforms.values()].some((p) => Object.values(p.socials).includes(c.url))) platforms.set(c.id, c);
  }
  const extra = indexCommunities([...platforms.values()]);
  const linked = new Map(directory.map((c) => [c.id, c]));
  for (const e of events) {
    const community = communityOf(e, lookup) ?? communityOf(e, extra, true);
    e.community = community?.name ?? null;
    e.community_id = community?.id ?? null;
    if (!community) continue;
    linked.set(community.id, community);
    e.socials = { ...community.socials, ...e.socials };
  }
  return [...linked.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}
