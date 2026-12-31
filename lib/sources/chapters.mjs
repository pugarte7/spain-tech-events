// Public, dated community activities. No attendee lists or private calendars.
import { cityIn, offTopic, regionOf } from "../classify.mjs";
import { inSpain } from "../coverage.mjs";
import { entries } from "../ical.mjs";
import { textOf } from "../html.mjs";
import { MONTHS } from "./confsites.mjs";

export function wordpress(data) {
  if (data?.error || !Array.isArray(data?.events)) throw new Error("Missing WordPress events");
  return data.events.flatMap(e => {
    if (!inSpain(e.location?.country) || !e.url || !e.date) return [];
    const online = /^online\b/i.test(e.location.location) || e.is_online === true;
    const date = value => value ? value.replace(" ", "T").replace(/T00:00:00$/,"") : null;
    const city = online ? null : e.location.location?.split(",")[0];
    const meeting = e.type === "meetup";
    return [{ source:"wordpress", source_id:e.url, title:textOf(e.title), url:e.url, start:date(e.date), end:date(e.end_date),
      timezone:/Canaria|Tenerife|Lanzarote|Las Palmas/i.test(city) ? "Atlantic/Canary" : "Europe/Madrid",
      city, online, organizer:e.meetup || "WordPress", socials:e.meetup_url ? {group:e.meetup_url} : null,
      keywords:"WordPress PHP", trusted:true, fallback_type:meeting ? "meetup" : "conference" }];
  });
}

/** PicaHack titles its talks with a code ("PicaCharla Fotos1"): the description says the subject. */
export const keepsTalk = ({ description }) => !offTopic(description);

const PICAHACK = "https://www.picahack.org/", LONG_DAY = /(\d{1,2}) de (\p{L}+) de (20\d\d)[^(]*\((\d\d:\d\d) h\) en (?:el |la )?(.+?)\.?$/u;

/** The programmes the front page links to: "/ciclo-charlas-diciembre-2026-enero-2027.html". */
export function programmes(home, today) {
  return [...new Set([...home.replace(/<!--[\s\S]*?-->/g, "").matchAll(/href="\/?([^"/]+-(\p{L}+)-(20\d\d)\.html)"/gu)]
    .filter(([, , month, year]) => MONTHS[month] && `${year}-${String(MONTHS[month]).padStart(2, "0")}` >= today.slice(0, 7)).map(([, path]) => PICAHACK + path))];
}

/** Day → what the programme says of that talk. */
export function sessions(html, url) {
  return new Map([...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].flatMap(([, item]) => {
    const text = textOf(item), found = text.match(LONG_DAY), [, day, month, year, time, venue] = found ?? [];
    return MONTHS[month] ? [[`${year}-${String(MONTHS[month]).padStart(2, "0")}-${day.padStart(2, "0")}`, { time, venue:venue.trim(), url, about:text.slice(0, found.index).replace(/\p{L}+\s*$/u, "").trim() }]] : [];
  }));
}

/** The calendar is written months ahead and not corrected when a talk moves to
 * another venue; the programme is, so on a day both have, the programme rules. */
export function picahack(ics, programme = new Map()) {
  return entries(ics).flatMap(({field,start,end}) => {
    const now = programme.get(start.slice(0, 10)), venue = now?.venue ?? field("LOCATION"), city = cityIn(venue);
    if (regionOf(city) !== "AS") return [];
    const moved = now && start.slice(11, 16) !== now.time;
    // New talks keep the link of an earlier month's programme.
    const link = field("URL"), month = link?.match(/-(\p{L}+)-(20\d\d)\.html$/u);
    const current = !month || start.startsWith(`${month[2]}-${String(MONTHS[month[1]]).padStart(2, "0")}`);
    return [{ source:"picahack", source_id:field("UID"), title:field("SUMMARY"), start:moved ? `${start.slice(0, 11)}${now.time}:00` : start, end:moved ? null : end, city, venue,
      organizer:"Pica Pica HackLab", description:now?.about || field("DESCRIPTION"), url:now?.url ?? (link && current ? link : PICAHACK),
      keywords:"informática libre open source", trusted:true, fallback_type:"talk" }];
  });
}

export async function crawlPicahack(http, now = new Date()) {
  const ics = await http.text(`${PICAHACK}cal.ics`);
  try {
    const known = new Map();
    for (const url of programmes(await http.text(PICAHACK), now.toISOString()).slice(0, 2))
      for (const [day, talk] of sessions(await http.text(url), url)) known.set(day, talk);
    return picahack(ics, known);
  } catch (error) { return { records:picahack(ics), warning:`PicaHack programme: ${error.message}` }; }
}

export function ctftime(list) {
  if (!Array.isArray(list)) throw new Error("Missing CTFtime calendar");
  return list.flatMap(e => {
    // An online competition without explicit Spanish attribution is global.
    const place = String(e.location ?? "").split(/,\s*/);
    if (!inSpain(place.at(-1)) || !e.id || !e.title || !e.start || !e.ctftime_url) return [];
    return [{ source:"ctftime", source_id:e.id, title:e.title, url:e.ctftime_url, register_url:e.url, start:e.start,
      end:e.finish, online:e.onsite === false, city:e.onsite && place.length > 1 ? place[0] : null,
      keywords:"CTF ciberseguridad", trusted:true, fallback_type:"hackathon" }];
  });
}
