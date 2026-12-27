// Exponential Fellowship's events page lists its upcoming events with the day,
// the time and the city. The page also names guests: none of that is read.
import { municipality } from "../../api/_municipalities.js";
import { canonicalCity, localIso, regionOf } from "../classify.mjs";
const PAGE = "https://www.goexponential.org/events";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parse(html) {
  const flight = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)<\/script>/g)].map(([, chunk]) => JSON.parse(`"${chunk}"`)).join("");
  const upcoming = flight.match(/"upcoming":(\[[\s\S]*?\]),"past":/)?.[1];
  if (!upcoming) throw new Error("Missing Exponential events");
  return JSON.parse(upcoming).flatMap((e) => {
    const [, hour, minute, half] = /^(\d{1,2}):(\d\d) ?([AP])M$/i.exec(e.time) ?? [];
    const month = MONTHS.indexOf(e.monthShort) + 1, city = canonicalCity(e.city);
    if (!hour || !month || !(regionOf(city) || municipality(city))) return [];
    const two = (n) => String(n).padStart(2, "0");
    const time = `${two(hour % 12 + (/p/i.test(half) ? 12 : 0))}:${minute}`;
    return [{ source: "exponential", source_id: e.id, title: e.name, url: e.href.replace("//lu.ma/", "//luma.com/"),
      start: localIso(`${e.year}-${two(month)}-${two(e.day)}T${time}`), end: null, city, online: false, organizer: "Exponential Fellowship" }];
  });
}

export const crawl = async (http) => parse(await http.text(PAGE));
