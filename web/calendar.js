// Day arithmetic is on YYYY-MM-DD values. No device time zone or DST shift.
export const shift = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);

const escape = (s) => String(s).replaceAll("\\", "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/([,;])/g, "\\$1");
const dateValue = (s) => s.replaceAll("-", "");
const timestamp = (s) => new Date(s).toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
// RFC 5545 folds at 75 bytes, including the space on continuation lines.
function fold(line) {
  let n = 0, out = "";
  for (const c of line) {
    const cp = c.codePointAt(0), bytes = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
    if (n + bytes > 75) { out += "\r\n "; n = 1; }
    out += c;
    n += bytes;
  }
  return out;
}

export function invite(e, now = new Date()) {
  // An all-day range with only the opening time known must still reserve
  // the remaining dates in the exported calendar.
  const timed = e.start.includes("T") && !(e.end && !e.end.includes("T") && e.end > e.date);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Spain Tech Events//Agenda//ES",
    "BEGIN:VEVENT", "UID:" + escape(e.id) + "@spaintechevents.com", "DTSTAMP:" + timestamp(now),
    "SUMMARY:" + escape(e.title), timed ? "DTSTART:" + timestamp(e.start) : "DTSTART;VALUE=DATE:" + dateValue(e.date)];
  if (timed && e.end?.includes("T") && Date.parse(e.end) > Date.parse(e.start)) lines.push("DTEND:" + timestamp(e.end));
  if (!timed) lines.push("DTEND;VALUE=DATE:" + dateValue(shift(e.end?.slice(0, 10) || e.date, 1)));
  const place = e.online ? "Online" : [e.venue, e.address, e.cities?.join(", ") || e.city].filter(Boolean);
  if (place.length) lines.push("LOCATION:" + escape(e.online ? place : [...new Set(place)].join(", ")));
  lines.push("URL:" + e.url.replace(/[\r\n]/g, ""), "DESCRIPTION:" + escape(e.source + " · " + e.url),
    "END:VEVENT", "END:VCALENDAR", "");
  return lines.map(fold).join("\r\n");
}
