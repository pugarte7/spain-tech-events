import { dayOf } from "./classify.mjs";
import { entries } from "./ical.mjs";

// Only resolve missing or contradictory deadlines. Sessionize publishes a
// separate calendar reminder for speakers, not the conference calendar.
const slug = (url) => /^https:\/\/sessionize\.com\/([a-z0-9_-]+)\/?$/i.exec(url)?.[1]?.toLowerCase();
export async function completeDeadlines(events, http) {
  const pending = events.filter((e) => !e.cfp_end && slug(e.cfp_url));
  for (const e of pending.slice(0, 6)) {
    const name = slug(e.cfp_url);
    const url = "https://sessionize.com/add-to-calendar/cfs/" + name;
    try {
      const reminders = entries(await http.text(url));
      if (reminders.length !== 1) continue;
      const [{ start, end, field }] = reminders;
      if (slug(field("LOCATION")) !== name || start !== end || !start.endsWith("Z") ||
          !/deadline to submit a session/i.test(field("SUMMARY"))) continue;
      if (dayOf(start) > e.date || (e.cfp_start && Date.parse(start) < Date.parse(e.cfp_start))) continue;
      e.cfp_end = start;
      e.cfp_deadline_source = url;
      delete e.cfp_conflict;
    } catch { /* Leave the link available without an unverified deadline. */ }
  }
}
