// How much of a description the index keeps, and where it starts and stops: at
// what the title and the date do not say already, and at the end of a sentence.
const LONG = 800, SHORT = 400;
// Their terms limit copying (personal use only, no copies without permission,
// no substantial part): from these a short extract is enough.
const LIMITED_SOURCES = new Set(["meetup", "meetup-groups", "meetup-cities", "meetup-extra", "meetup-search", "eventbrite", "startupjobs", "tedx", "cibernarium",
  "dimedu", "ismsforum", "afe", "ciberliga", "runroom", "onklub", "mlh", "ctftime", "redseguridad", "telegram", "telegram-extra", "x"]);
const LIMITED_SITES = /(?:^|\.)(?:meetup\.com|eventbrite\.[a-z.]+|startupjobs\.es|ted\.com|cibernarium\.barcelonactiva\.cat|ning\.com|ismsforum\.com|afe\.es|guardiacivil\.es|runroom\.com|onklub\.com|mlh\.com|ctftime\.org|redseguridad\.com|t\.me|x\.com|tecnalia\.com|firabarcelona\.com|palcongres-vlc\.com|idc\.com|nebrija\.es|uam\.es|grafana\.com|taigranada\.com|databricks\.com|snowflake\.com|guadalindie\.com|aisummitbarcelona\.com)$/;
/** Whether the terms of the list or of the site limit what may be copied. */
export const limitsCopies = ({ source, url }) => LIMITED_SOURCES.has(source) || LIMITED_SITES.test(URL.canParse(url ?? "") ? new URL(url).host : "");

// --- The start -----------------------------------------------------------------------

const MONTHS = ["enero|january|gener|xaneiro|jan", "febrero|february|febrer|febreiro|feb", "marzo|march|març|mar", "abril|april|abr|apr", "mayo|may|maig|maio", "junio|june|juny|xuño|jun",
  "julio|july|juliol|xullo|jul", "agosto|august|agost|ago|aug", "septiembre|setiembre|september|setembre|setembro|sept|sep", "octubre|october|outubro|oct", "noviembre|november|novembre|novembro|nov",
  "diciembre|december|desembre|decembro|dic|dec"];
const NAMED = MONTHS.map((names) => names.split("|").filter((name) => name !== "mar").join("|"));
const DEADLINE = /(?:hasta|antes del?|until|before|through|\bby|deadline|inscri\p{L}*|matr[ií]cula|plazo|fins|abans)[^.;]{0,30}$/iu;
/** Whether a text is about another edition: it names only an earlier year, or every day it gives is far from the event's. */
export function datedElsewhere(text, { title = "", start, end }) {
  if (!start) return false;
  const year = start.slice(0, 4), name = title.replace(/\s*\b20\d\d\b.*$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const edition = name.length > 3 && !text.includes(year) && text.match(new RegExp(`(?:^|[^\\p{L}])${name}\\s+(20\\d\\d)\\b`, "iu"))?.[1];
  if (edition && edition < year && !title.includes(edition)) return true;
  const days = [];
  let told = false;
  NAMED.forEach((names, month) => {
    const number = "\\d{1,2}(?:st|nd|rd|th|º)?";
    for (const pattern of [`(?<!\\d)${number}(?:(?:\\s*(?:,|y|i|and|&|al?|to|-|–)\\s*(?:the\\s+)?)+${number})*\\s+(?:de\\s+|d['’]|of\\s+)?(?:${names})\\b`, `\\b(?:${names})\\s+${number}(?:\\s*[-–]\\s*${number})?(?![\\d:])`])
      for (const m of text.matchAll(new RegExp(pattern, "giu"))) {
        told ||= !DEADLINE.test(text.slice(0, m.index));
        const said = text.slice(m.index + m[0].length).match(/^,?\s+(?:del?\s+)?(20\d\d)\b/)?.[1] ?? year;
        for (const day of m[0].match(/\d{1,2}/g)) days.push(Date.UTC(said, month, day));
      }
  });
  const [from, to] = [start, end ?? start].map((iso) => Date.parse(iso.slice(0, 10))), NEAR = 3 * 864e5;
  return told && !days.some((day) => day >= from - NEAR && day <= to + NEAR);
}

const WEEKDAY = "(?:(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge)\\s*,?\\s+)?";
const DAY_LABEL = new RegExp(`(?<!\\p{L})${WEEKDAY.slice(0, -1)}(\\d{1,2})\\s+(?:de\\s+|d['’]\\s*)?(?:${MONTHS.map((names) => `(${names})`).join("|")}):`, "giu");
/** A programme told day by day, without the days that are another event's: the
 * free evening before a conference does not make the conference free. */
export function ofItsDays(text, { start, end }) {
  const marks = [...text.matchAll(DAY_LABEL)].map((m) => ({ at: m.index, day: `${String(m.slice(2).findIndex(Boolean) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` }));
  const [from, to] = [start, end ?? start].map((iso) => iso.slice(5, 10)), own = marks.map(({ day }) => day >= from && day <= to);
  if (marks.length < 2 || !own.includes(true)) return text;
  return [text.slice(0, marks[0].at), ...marks.map(({ at }, i) => own[i] ? text.slice(at, marks[i + 1]?.at) : "")].join("");
}
const SEPARATOR = /^[\s·|,.;:»>–—!-]+/u;
// What follows a heading: a mark, or a new sentence. "KubeCon is…" goes on, and so
// does "Cesinf XII" or "World Congress - MOW", with the rest of the name.
const opens = (rest) => !/^[\s-]*\p{Lu}{2,}(?!\p{L})/u.test(rest) &&
  (/^\s*[·|:!–—]/u.test(rest) || /^\s*(?:[-.]\s+)?["“«¿¡]?(?:\p{Lu}|\p{Extended_Pictographic})/u.test(rest));

const letters = (s) => s.normalize("NFKD").replace(/[^\p{L}\d]/gu, "").toLowerCase();
/** What is left of a text after a title it opens with, or null. */
function afterTitle(text, title) {
  const whole = title.trim();
  const shapes = [whole, whole.replace(/\s*[([][^)\]]*[)\]]\s*$/, ""), whole.replace(/[\s,–-]*\b20\d\d\s*$/, ""), whole.split(/\s+[|–—-]\s+|:\s/)[0]];
  for (const goal of new Set(shapes.map(letters))) {
    if (goal.length < 6) continue;
    let said = "", at = 0;
    for (const char of text) {
      if (said.length >= goal.length) break;
      said += letters(char); at += char.length;
      if (!goal.startsWith(said)) break;
    }
    if (said === goal && opens(text.slice(at))) return text.slice(at);
  }
  return null;
}
/** What is left of a text after the day of the event, and its hour if the event has it, or null. */
function afterDate(text, { start, end, city }) {
  const [, month, day] = start.slice(0, 10).split("-").map(Number), names = `(?:${MONTHS[month - 1]})\\.?`;
  const d = `0?${day}(?:st|nd|rd|th|º)?`, year = `(?:\\s*(?:,|de|del)?\\s*${start.slice(0, 4)})?`;
  const date = new RegExp(`^${WEEKDAY}(?:${d}\\s+(?:de\\s+|d['’]\\s*|of\\s+)?${names}${year}|${names}\\s+${d}${year}|${d}[/.-]0?${month}[/.-](?:20)?${start.slice(2, 4)})(?![\\p{L}\\d]*[-–]\\d)`, "iu").exec(text);
  if (!date) return null;
  let rest = text.slice(date[0].length);
  const time = /^[\s·|,–—-]*(?:a las |a les |at )?(\d{1,2})[:.](\d{2})(?:\s*(?:[-–—]|a)\s*(\d{1,2})[:.](\d{2}))?\s*(?:h(?:oras|rs)?\b\.?|h(?=\p{Lu}))?/iu.exec(rest);
  if (time) {
    const is = (iso, h, m) => iso?.slice(11, 16) === `${h.padStart(2, "0")}:${m}`;
    if (!is(start, time[1], time[2]) || (time[3] && !is(end, time[3], time[4]))) return null;
    rest = rest.slice(time[0].length);
  }
  const place = rest.replace(SEPARATOR, "");
  if (city && place.startsWith(`${city} `) && opens(place.slice(city.length))) rest = place.slice(city.length);
  return opens(rest) ? rest : null;
}
// The form of a university course, which its own page repeats field by field.
const FORM = /^Cr[eé]ditos ECTS:.*?\bOBJETIVOS\s+(?=\p{Lu})/u;
/** A description without the title and the date it opens with, when enough is left. */
export function withoutHeading(text, { title, start, end, city }) {
  let rest = text.replace(FORM, "");
  for (let i = 0; i < 4; i++) {
    const next = afterTitle(rest, title) ?? afterDate(rest, { start, end, city });
    if (next == null) break;
    rest = next.replace(SEPARATOR, "");
  }
  return rest === text || rest.length < 60 ? text : rest.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

// --- The end -------------------------------------------------------------------------

// "Dr. Pérez", "p. ej.", "J. García" and "2. Contenido" do not end a sentence.
const UNFINISHED = /(?:^|[\s(])(?:\p{Lu}|\d{1,2}|sra?|dra?|prof|ing|lic|st|mr|mrs|ms|vs|ej|p|pp|p[aá]g|n[uú]m|n[ºo]|art|av|avda|aprox|tel|e\.g|i\.e|inc|ltd|ee|uu|eds?|vol)\.$/iu;
/** The text up to the last sentence that fits; up to the last word, with a mark, when none does. */
export function upToSentence(text, max) {
  // Some calendars cut the text themselves, in the middle of a word.
  const cutBefore = text.length >= SHORT - 10 && text.endsWith("…");
  if (text.length <= max && !cutBefore) return text;
  let cut = 0;
  for (const m of text.slice(0, max + 1).matchAll(/[.!?…]+["”»')\]]*(?=\s)/gu)) {
    const upTo = text.slice(0, m.index + m[0].length), next = text.slice(upTo.length).trimStart();
    if (upTo.length <= max && !UNFINISHED.test(upTo) && !/^[\p{Ll}]/u.test(next)) cut = upTo.length;
  }
  if (cut >= Math.min(max, text.length) / 2) return text.slice(0, cut);
  if (text.length <= max) return text;
  const words = text.slice(0, max - 1);
  return `${words.slice(0, Math.max(words.lastIndexOf(" "), max / 2)).replace(/[\s,;:·|–—-]+$/u, "")}…`;
}

/** The description that the index keeps of an event, from a clean text. */
export function excerpt(text, event) {
  if (!text) return null;
  if (limitsCopies(event)) return text.length > SHORT ? `${text.slice(0, SHORT - 1)}…` : text;
  return upToSentence(withoutHeading(text, event), LONG);
}
