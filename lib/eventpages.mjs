// What an event's own page says when its listing says nothing: a description
// and the facts it labels ("Número de plazas", "Nivel", "Horas totales"). Each
// page is read once, in the daily crawl's own turn for that site, and what it
// gave is carried from one index to the next. A site's robots.txt decides
// whether it is read, and how slowly. Nothing about teachers or speakers is kept.
import { addDetails, DETAIL_FIELDS, cleanText, detailsOf } from "../api/_details.js";
import { AGENT, jsonLd } from "./http.mjs";
import { switchedOff } from "../api/_reading.js";
import { asidesOf, keywordsOf, norm, relevance, topicsOf } from "./classify.mjs";
import { withoutContacts } from "./contacts.mjs";
import { datedElsewhere } from "./excerpts.mjs";
import { textOf } from "./html.mjs";

/** Pages a day, and pages a day of one site: what is left waits for tomorrow. */
const A_DAY = 240, A_SITE = 60, SITE_SECONDS = 150;
// Sites whose events already come complete from their source, that ask not to be
// read this way, or whose pages are an app, a login or somebody's contact details.
const NOT_HERE = /(?:^|\.)(?:eventbrite\.[a-z.]+|meetup\.com|luma\.com|lu\.ma|ted\.com|linkedin\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|t\.me|youtube\.com|google\.com|forms\.gle|bit\.ly|globalgamejam\.org|afe\.es|palmaactiva\.empleactiva\.com|kzgunea\.eus)$/;
const SHORT = 60;
/** An event whose listing says next to nothing about it. */
const isBare = (e) => (e.description ?? "").length < SHORT;

// --- robots.txt ----------------------------------------------------------------------

/** What a robots.txt says to a name: whether a path may be read, and the seconds between two pages. */
export function robotsFor(text, agent = AGENT) {
  const name = agent.split("/")[0].toLowerCase(), groups = [];
  let group = null, open = false;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*$/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) ?? [];
    if (!field) continue;
    const key = field.toLowerCase();
    if (key === "user-agent") {
      if (!open) groups.push(group = { agents: [], rules: [], delay: 0 });
      group.agents.push(value.toLowerCase());
      open = true;
      continue;
    }
    open = false;
    if (!group) continue;
    if (key === "crawl-delay") group.delay = Number(value) || 0;
    if ((key === "disallow" || key === "allow") && value) group.rules.push([value, key === "allow"]);
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && name.includes(a)));
  const mine = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  const rules = mine.flatMap((g) => g.rules).map(([path, allow]) => ({ allow, length: path.length,
    pattern: new RegExp("^" + path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\?\$$/, "$")) }));
  return {
    delay: Math.max(0, ...mine.map((g) => g.delay)),
    // The longest rule that matches decides, and a tie goes to "allow".
    allows: (path) => (rules.filter((r) => r.pattern.test(path)).sort((a, b) => b.length - a.length || b.allow - a.allow)[0]?.allow ?? true),
  };
}

// --- One page ------------------------------------------------------------------------

const attr = (tag, name) => textOf(tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))?.slice(1).find((v) => v != null) ?? "");
function metaOf(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const named = (name) => tags.find((tag) => norm(attr(tag, "name") || attr(tag, "property")) === name);
  return ["og:description", "description", "twitter:description"].map((name) => named(name) && attr(named(name), "content")).find((v) => v?.length >= SHORT) ?? "";
}
/** The text of a page, a line per block. */
export function linesOf(html) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style|svg|nav|header|footer|form|noscript|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(?:p|div|li|h\d|td|th|tr|dt|dd|section|article|span|strong|b)>|<br\s*\/?>/gi, "\u0001");
  return textOf(body).split("\u0001").map((line) => cleanText(line.trim())).filter(Boolean);
}

// The labels that open a section or a datum, so that one ends where the next begins.
const HEADING = /^(?:descripci[oó]n|descripció|descrición|description|objetivos?|objectius?|obxectivos|contenidos?|continguts?|temario|programa|program|agenda|dirigido a|dirigit a|perfil del docente|profesores|profesorado|docentes?|ponentes?|speakers?|requisitos|metodolog[ií]a|horarios?|fechas?|lugar|ubicaci[oó]n|inscripci[oó]n(?:es)?|reservar(?: plaza)?|modalidad|formato|nivel|nivell|centro|tema|organizador|precio|preu|matr[ií]cula|certificaci[oó]n|examen certificaci[oó]n|tecnolog[ií]as|datos generales|criterio de selecci[oó]n|plazas (?:totales|libres)|n[uú]mero de .{3,20}|horas .{5,10}|compartir|contacto|asistencia|cr[eé]ditos|otras ediciones|pr[oó]ximos eventos.*|eventos relacionados|ver m[aá]s.*|temática.*|volver a.*|webinar|men[uú])\s*:?$/i;
const PEOPLE = /^(?:perfil del docente|profesores|profesorado|docentes?|ponentes?|speakers?)\s*:?$/i;
const LEGAL = /cookies?|almacenamiento o acceso t[eé]cnico|something went wrong|pol[ií]tica de privacidad|aviso legal|datos personales|javascript|iniciar? sesi[oó]n|newsletter|adre[çc]a de correu|i consent to|todos los derechos|formulari/i;
// Code that leaked into the text, a timetable or a postal address in place of a description.
const NOT_PROSE = /=>|\b\d\d:\d\d-\d\d:\d\d\b.{0,40}(?:calle|carrer)|^\d{1,2}[:.]\d\d\b|[{}<>]|\bthis\.\w|^\d+, (?:calle|carrer|avenida|avinguda|plaza|plaça)\b/i;
// Paragraphs of an event's page that sell a stand, thank a sponsor or quote a guest.
const PITCH = /sponsor|patrocin|exhibit(?:or|ion booth)|\bbooth\b|discount|descuento|\bawards?\b|\bwinners\b|\binterview with\b|\btu marca\b|your (?:brand|company)|^["“«]/i;
const ADDRESS = /^(?:Edificios?|Avenida|Calle|Carrer|Plaza|Fira Gran) \p{Lu}/u;
function section(lines, title) {
  const from = lines.findIndex((line) => title.test(line));
  if (from < 0) return "";
  const out = [];
  for (const line of lines.slice(from + 1, from + 30)) {
    if (HEADING.test(line) || out.join(" ").length > 700) break;
    if (!LEGAL.test(line)) out.push(line.replace(/^[●•▪·*–-]\s*/, ""));
  }
  return out.join(" ");
}
const DAYS = /(\d{1,2})\/(\d{1,2})\/(20\d\d)/g;
// A label and how its value reads.
const FACTS = [
  [/^(?:n[uú]mero de plazas|plazas totales|aforo(?: m[aá]ximo)?)$/i, (v) => /^\d{1,4}$/.test(v) && Number(v) > 2 && { capacity: Number(v) }],
  [/^(?:n[uú]mero de horas|horas totales|horas lectivas|duraci[oó]n)$/i, (v) => /^\d{1,3}(?:[.,]\d{1,2})?(?: ?h(?:oras)?\.?)?$/i.test(v) && parseFloat(v) > 0 && { duration_hours: parseFloat(v.replace(",", ".")) }],
  [/^(?:nivel|nivell)$/i, (v) => { const { level } = detailsOf({ title: "", description: `Nivel ${v}` }); return level && { level }; }],
  [/^(?:matr[ií]cula|precio|preu|cuota)$/i, (v) => { const { free, price_min, currency } = detailsOf({ title: "", description: `Precio: ${v}` });
    return /^(?:gratuit[oa]|gratis)\b/i.test(v) ? { free: true } : price_min ? { free, price_min, currency } : null; }],
  [/^(?:per[ií]odo de registro|plazo de inscripci[oó]n|fecha l[ií]mite.*)$/i, (v) => {
    const last = [...v.matchAll(DAYS)].map(([, d, m, y]) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`).filter((day) => Number.isFinite(Date.parse(day))).at(-1);
    return last && { signup_until: last }; }],
  [/^certificaci[oó]n$/i, (v) => /^s[ií]$/i.test(v) && { certificate: true }],
];
/** The facts a page gives with a label, on one line or on two. */
export function factsOf(lines) {
  const out = {}, evidence = {}, tools = [];
  lines.forEach((line, i) => {
    const [, label, same] = line.match(/^([^:]{4,40}):\s*(\S.*)$/) ?? [null, line.replace(/\s*:$/, ""), null];
    const value = same ?? lines[i + 1];
    if (!value || value.length > 80) return;
    if (/^(?:tecnolog[ií]as|examen certificaci[oó]n)$/i.test(label)) tools.push(value);
    for (const [pattern, read] of FACTS) {
      const got = pattern.test(label) && read(value);
      if (!got) continue;
      for (const [field, v] of Object.entries(got)) if (!(field in out)) { out[field] = v; evidence[field] = `${label}: ${value}`; }
    }
  });
  return { ...out, evidence, tools };
}

const telling = (text) => new Set(norm(text).split(/[^a-z0-9+#]+/).filter((w) => w.length > 4 && !/^20\d\d$/.test(w)));
/** What a page says of an event, or null when the page is about something else. */
export function readPage(html, event) {
  const lines = linesOf(html), text = norm(lines.join(" ") + " " + textOf(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]));
  const words = [...telling(event.title)];
  if (words.length && words.filter((w) => text.includes(w)).length / words.length < 0.6) return null;
  // Whatever follows the teachers' heading, up to the next one, is about them.
  const kept = [];
  let people = false;
  for (const line of lines) {
    if (HEADING.test(line)) people = PEOPLE.test(line);
    if (!people) kept.push(line);
  }
  const end = kept.findIndex((line) => /^(?:pr[oó]ximos eventos|eventos relacionados|otras ediciones|tambi[eé]n te puede)/i.test(line));
  const own = end > 0 ? kept.slice(0, end) : kept;
  // Twice: many sites publish their HTML escaped.
  const clean = (value) => cleanText(withoutContacts(textOf(textOf(value))), event.title);
  const about = (value) => value.length >= SHORT && !ADDRESS.test(value) && !datedElsewhere(value, event) && !LEGAL.test(value.slice(0, 160)) && !NOT_PROSE.test(value);
  const meta = clean(metaOf(html)), path = new URL(event.url).pathname;
  // A site's own slogan is on all its pages: the event's own says the words of its title.
  const shared = words.filter((w) => norm(meta).includes(w)).length;
  const ofThis = path.length < 2 || shared > 1 || (shared && words.length < 4);
  const headed = (is) => own.findLastIndex((line, i) => i < 60 && is(norm(line))), exact = headed((line) => line.endsWith(norm(event.title)));
  const start = exact >= 0 ? exact : headed((line) => line.length < 140 && words.length > 1 && words.every((w) => line.includes(w)));
  // A link or a bold word splits a sentence: what goes on in lower case joins what came before.
  const paragraphs = own.slice(start + 1, start + 60).reduce((out, line) => {
    if (out.length && /^[\p{Ll},.;:)]/u.test(line)) out[out.length - 1] += ` ${line}`; else out.push(line);
    return out;
  }, []);
  const first = paragraphs.slice(0, 40).filter((line) => line.length >= 90 && !LEGAL.test(line) && !PITCH.test(line) && !ADDRESS.test(line)).slice(0, 3).join(" ");
  // The latest news of the site, each with its link, are not about the event.
  const news = /\b(?:read more|leer m[aá]s|llegir m[eé]s)\b/i.test(first);
  const published = jsonLd(html).find((node) => /Event|Course/.test(String(node["@type"])) && typeof node.description === "string");
  // A site that says the same of all its events leaves the next one.
  const texts = [...new Set([clean(published?.description), clean(section(own, /^(?:descripci[oó]n|descripció|descrición|description)\s*:?$/i)), ofThis ? meta : "",
    clean(start >= 0 && !news && /^[^\p{L}]*\p{Lu}.*[.!?](?:\s|$)/u.test(first) ? first : ""), clean(section(own, /^(?:objetivos?|objectius?|obxectivos)\s*:?$/i))])].filter(about);
  // A summary cut short gives way to the text it was cut from.
  const cut = (text) => /(?:…|\.{3})$/.test(text) && texts.some((other) => other.length > text.length && other.includes(text.slice(0, 60)));
  const [description = "", ...others] = texts.filter((text) => !cut(text));
  const { tools, ...facts } = factsOf(own);
  const ages = own.find((line) => line.length < 140 && /(?:orientado|dirigido|dirixido) a .*\d{1,2} (?:a|y) \d{1,2} a[nñ]os/i.test(line)) ?? "";
  const needs = section(own, /^requisitos\s*:?$/i).slice(0, 110);
  return { description, others, tools, facts, more: [ages, needs && `Requisitos: ${needs}`].filter(Boolean).join(". ") };
}

/** Puts a page's reading into its event. Returns whether it gave anything. */
export function addPage(event, page, clip) {
  if (!page) return false;
  const { description, tools, facts, more } = page, before = JSON.stringify(event);
  if (isBare(event) && description.length > (event.description ?? "").length) { event.description = clip(description, event); event.description_source = "page"; }
  const ends = (event.end ?? event.date).slice(0, 10);
  if (facts.signup_until > ends) delete facts.signup_until;
  addDetails(event, facts);
  addDetails(event, detailsOf({ title: event.title, description: [description, more].filter(Boolean).join(". "), date: event.date, end: event.end, online: event.online }));
  const text = `${event.organizer ?? ""} ${description} ${tools.join(" ")}`;
  event.topics = [...new Set([...event.topics, ...topicsOf(event.title, text)])];
  event.keywords = [...new Set([...event.keywords, ...keywordsOf(event.title, `${description} ${tools.join(" ")}`)])];
  if (event.borderline && relevance({ title: event.title, organizer: event.organizer, venue: event.venue, description, source: event.source }) === "yes") delete event.borderline;
  return JSON.stringify(event) !== before;
}

// --- The daily turn --------------------------------------------------------------------

const CARRIED = ["description_source", ...DETAIL_FIELDS];
/** What yesterday's index already read from this event's page. */
function carry(event, prior) {
  if (!prior?.page_read || prior.url !== event.url) return false;
  event.page_read = prior.page_read;
  if (isBare(event) && prior.description_source === "page") event.description = prior.description;
  const { evidence = {} } = prior;
  for (const field of CARRIED) if (event[field] == null && prior[field] != null) {
    event[field] = prior[field];
    if (evidence[field]) event.evidence = { ...event.evidence, [field]: evidence[field] };
  }
  // The rules may have learnt since then that a word was said in passing.
  const passing = new Set(asidesOf(`${event.title}. ${event.description ?? ""}`));
  event.topics = [...new Set([...event.topics, ...prior.topics])];
  event.keywords = [...new Set([...event.keywords, ...prior.keywords.filter((id) => !passing.has(id))])];
  if (!prior.borderline) delete event.borderline;
  return true;
}

/** Drops the descriptions that a site repeats under events that have little in common: they are about the site. */
export function withoutSlogans(read) {
  const said = new Map();
  let again = false;
  for (const [event, page] of read) if (page?.description) (said.get(page.description) ?? said.set(page.description, []).get(page.description)).push([event, page]);
  for (const group of said.values()) {
    const titles = [...new Set(group.map(([event]) => event.title))].map(telling);
    if (titles.length < 3 || [...titles[0]].filter((w) => titles.every((words) => words.has(w))).length > 1) continue;
    for (const [, page] of group) {
      page.description = page.others?.shift() ?? "";
      if (page.description) again = true; else page.more = "";
    }
  }
  if (again) withoutSlogans(read);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Reads the page of each event whose listing says nothing, once, and never insists. */
export async function completeFromPages(events, http, { previous = [], today, clip, wait = sleep, aDay = A_DAY, aSite = A_SITE } = {}) {
  const prior = new Map(previous.flatMap((e) => [e.id, ...(e.also_ids ?? [])].map((id) => [id, e])));
  const times = new Map();
  for (const e of events) times.set(e.url, (times.get(e.url) ?? new Set()).add(norm(e.title)));
  const sites = new Map();
  let left = aDay;
  for (const event of events) {
    const { host, protocol } = new URL(event.url);
    if (switchedOff(host) || carry(event, prior.get(event.id)) || !isBare(event) || left <= 0) continue;
    // One address for several events is a calendar, not the page of any of them.
    if (!/^https?:$/.test(protocol) || NOT_HERE.test(host) || times.get(event.url).size > 1) continue;
    const list = sites.get(host) ?? sites.set(host, []).get(host);
    if (list.length < aSite) { list.push(event); left--; }
  }
  const report = { asked: 0, read: 0, useful: 0 };
  await Promise.all([...sites].map(async ([host, list]) => {
    let robots;
    try { robots = robotsFor(await http.text(`${new URL(list[0].url).origin}/robots.txt`)); }
    catch (error) { if (error.status !== 404 && error.status !== 410) return; robots = robotsFor(""); }
    const pages = new Map(), read = []; // two dates of one course share a page
    for (const event of list.slice(0, robots.delay > 1 ? Math.max(1, Math.floor(SITE_SECONDS / robots.delay)) : aSite)) {
      const url = new URL(event.url);
      if (!robots.allows(url.pathname + url.search)) continue;
      try {
        if (!pages.has(event.url)) {
          report.asked++;
          if (robots.delay > 1) await wait(robots.delay * 1000);
          pages.set(event.url, await http.text(event.url));
          report.read++;
        }
        event.page_read = today;
        read.push([event, readPage(pages.get(event.url), event)]);
      } catch (error) {
        // A refusal ends the turn of this site. A page that fails is asked again tomorrow.
        if ([401, 403, 405, 429].includes(error.status)) break;
      }
    }
    withoutSlogans(read);
    for (const [event, page] of read) if (addPage(event, page, clip)) report.useful++;
  }));
  return report;
}
