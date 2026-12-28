// A day as people write it in an address: "hoy", "mañana", "sábado", "27/12/2026", "27 de diciembre".
// The day goes before the month, as in Spain, unless it can only be the other way round.
import { norm } from "./_events.js";

const AHEAD = [["hoy", "today", "avui", "gaur", "hoxe"], ["manana", "tomorrow", "dema", "bihar"], ["pasado manana", "day after tomorrow", "dema passat", "etzi"]];
const WEEK = [["domingo", "sunday", "diumenge"], ["lunes", "monday", "dilluns"], ["martes", "tuesday", "dimarts"], ["miercoles", "wednesday", "dimecres"],
  ["jueves", "thursday", "dijous"], ["viernes", "friday", "divendres"], ["sabado", "saturday", "dissabte"]];
const MONTHS = ["ene|gen|xan|jan", "feb", "mar", "abr|apr", "may|mai", "jun|xun", "jul|xul", "ago|aug", "sep|set", "oct|out", "nov", "dic|des|dec"];
const NAME = `(${MONTHS.join("|")})[a-z]*\\.?`;
const shift = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);

/** The day in YYYY-MM-DD, or null when it cannot be told. With no year it is the next one that comes, or one of the last two months. */
export function dayNamed(text, today) {
  const said = norm(text).replace(/^(?:el|este|the|this)\s+/, "").replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const ahead = AHEAD.findIndex((names) => names.includes(said));
  if (ahead >= 0) return shift(today, ahead);
  const [, next, name] = said.match(/^(proximo |next )?([a-z]+)$/) ?? [], weekday = WEEK.findIndex((names) => names.includes(name));
  if (weekday >= 0) return shift(today, (weekday - new Date(today).getUTCDay() + 7) % 7 || (next ? 7 : 0));
  const at = (d, m, y) => {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return new Date(iso).getTime() && new Date(iso).toISOString().slice(0, 10) === iso ? iso : null;
  };
  const on = (d, m, y) => {
    if (y) return at(d, m, y.length === 2 ? `20${y}` : y);
    const year = Number(today.slice(0, 4)), soon = at(d, m, year);
    return soon && soon >= shift(today, -60) ? soon : at(d, m, year + 1);
  };
  const month = (word) => MONTHS.findIndex((list) => list.split("|").includes(word)) + 1;
  let m;
  if ((m = said.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return at(m[3], m[2], m[1]);
  if ((m = said.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?$/))) return on(m[1], m[2], m[3]) ?? on(m[2], m[1], m[3]);
  if ((m = said.match(new RegExp(`^(\\d{1,2})(?:º|o|st|nd|rd|th)? (?:de |d'|of )?${NAME}(?: (?:de |del )?(\\d{4}))?$`)))) return on(m[1], month(m[2]), m[3]);
  if ((m = said.match(new RegExp(`^${NAME} (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?$`)))) return on(m[2], month(m[1]), m[3]);
  return null;
}
