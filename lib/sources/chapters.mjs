// Public, dated community activities. No attendee lists or private calendars.
import { cityIn } from "../classify.mjs";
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

export function picahack(ics) {
  return entries(ics).flatMap(({field,start,end}) => {
    const venue = field("LOCATION");
    if (cityIn(venue) !== "Oviedo") return [];
    // New talks keep the link of an earlier month's programme.
    const link = field("URL"), month = link?.match(/-(\p{L}+)-(20\d\d)\.html$/u);
    const current = !month || start.startsWith(`${month[2]}-${String(MONTHS[month[1]]).padStart(2, "0")}`);
    return [{ source:"picahack", source_id:field("UID"), title:field("SUMMARY"), start, end, city:"Oviedo", venue,
      organizer:"Pica Pica HackLab", description:field("DESCRIPTION"), url:link && current ? link : "https://www.picahack.org/",
      keywords:"informática libre open source", trusted:true, fallback_type:"talk" }];
  });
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
