// HackBarna Digest's public iCal feed of in-person tech events in Barcelona.
import { entries } from "../ical.mjs";
export { stamp as madridIso } from "../ical.mjs";
const FEED = "https://digest.hackbarna.com/calendar.ics";

// Listed here at 17:00 in Barcelona; the Meetup page it links, which is read, says 18:00 and online.
const ONLINE = /^Speed Networking, Find Your Next Collaborator/;
// A burger, drinks and a DJ: the page itself says that it is not one more networking event.
const PARTY = /^SideQuest\b.*\bEOY Celebration\b/;
export const keepsEvent = ({ title }) => !ONLINE.test(title) && !PARTY.test(title);

export function parse(ics) {
  return entries(ics).flatMap(({ field, block, start, end }) => {
    const url = field("URL")?.split("?")[0];
    if (!url) return [];
    const description = field("DESCRIPTION")?.replace(/^Organiser:.*\n+/, "").replace(/\s*https?:\/\/digest\.hackbarna\.com\S*\s*$/, "");
    const address = field("LOCATION");
    return [{
      source: "hackbarna", source_id: field("UID") ?? url, title: field("SUMMARY"), url, start, end,
      city: "Barcelona", venue: address?.split(",")[0] || null, address, online: false,
      organizer: block.match(/^ORGANIZER;CN=([^:\n]*):/m)?.[1]?.trim()?.replace(/\\([,;\\])/g, "$1") || null,
      description, free: null, registration: null, trusted: true,
    }];
  });
}

export async function crawl(http, now = new Date()) {
  const day = (date) => date.toISOString().slice(0, 10);
  return parse(await http.text(FEED + "?lang=es&from=" + day(now) + "&to=" + day(new Date(now.getTime() + 365 * 86_400_000))));
}
