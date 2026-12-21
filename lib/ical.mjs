// Fields shared by the public calendars. Both feeds use UTC or Madrid time.
import { localIso } from "./classify.mjs";

export function stamp(value) {
  const match = value?.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/);
  if (!match) return null;
  const [, year, month, day, h, m, s, zone] = match;
  const date = [year, month, day].join("-");
  return h ? localIso(date + "T" + [h, m, s].join(":") + (zone ?? "")) : date;
}

export function entries(ics) {
  if (!/^BEGIN:VCALENDAR\r?$/m.test(ics)) throw new Error("Missing iCalendar feed");
  return ics.replace(/\r?\n[ \t]/g, "").split("BEGIN:VEVENT").slice(1).flatMap((chunk) => {
    const block = chunk.split("END:VEVENT")[0];
    const field = (name) => {
      const value = block.match(new RegExp("^" + name + "(?:;[^:\\n]*)?:(.*)$", "m"))?.[1]?.trim();
      return value?.replace(/\\([nN,;\\])/g, (_, c) => c.toLowerCase() === "n" ? "\n" : c) ?? null;
    };
    const start = stamp(field("DTSTART"));
    if (!start || field("STATUS") === "CANCELLED") return [];
    let end = stamp(field("DTEND"));
    // iCalendar's all-day end is exclusive. The index includes both days.
    if (end?.length === 10 && end > start && Number.isFinite(Date.parse(end)))
      end = new Date(Date.parse(end) - 86400000).toISOString().slice(0, 10);
    return [{ field, block, start, end }];
  });
}
