import { localIso } from "../api/_events.js";
import { clock, eventDetails, validDay } from "../api/_discovery.js";

const escape = (text) => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const text = (es, en) => `<span data-en="${escape(en)}">${escape(es)}</span>`;
const zone = event => event.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid";

function facts(events, communities, stamp) {
  function count(n, es, en) {
    if (n == null) return "";
    const label = n === 1 ? es[0] : es[1];
    const english = n === 1 ? en[0] : en[1];
    return `<span><b data-en="${n.toLocaleString("en-GB")}">${n.toLocaleString("es-ES")}</b> ${text(label, english)}</span>`;
  }
  const numbers = [count(events, ["evento", "eventos"], ["event", "events"]),
    count(communities, ["comunidad", "comunidades"], ["community", "communities"])].filter(Boolean);
  const date = new Date(stamp);
  const format = lang => date.toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: "Europe/Madrid" });
  const updated = !stamp || !Number.isFinite(date.getTime()) ? "" :
    `<time class="updated" datetime="${date.toISOString()}">${text("Eventos actualizados el " + format("es-ES"), "Events updated on " + format("en-GB"))}</time>`;
  return `<div class="facts">${numbers.join(" " + text("y", "and") + " ")}${updated}</div>`;
}

// Do not advertise a session once it starts. With only a date, retire it at
// the start of that day in the venue's time zone.
function deadline(event) {
  const start = event.start;
  if (typeof start !== "string" || !validDay(start.slice(0, 10))) return NaN;
  if (validDay(start)) return Date.parse(localIso(start + "T00:00", zone(event)));
  if (start[10] !== "T" || !Number.isFinite(Date.parse(start))) return NaN;
  return Date.parse(localIso(start, zone(event)));
}

function publicLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch { /* Missing registration link. Try the publisher. */ }
}

const prompts = [
  ["meetup", e => e.type === "meetup", "¿Hay algún meetup en", "Is there a meetup in"],
  ["workshop", e => e.type === "workshop", "¿Hay algún taller en", "Is there a workshop in"],
  ["hackathon", e => e.type === "hackathon", "¿Hay algún hackathon en", "Is there a hackathon in"],
  ["ai", e => /\b(AI|IA|Gemini|inteligencia artificial)\b/i.test(e.title), "¿Hay algo de IA en", "Any AI events in"],
  ["free", e => e.free === true, "¿Hay algo gratis en", "Any free events in"],
  ["city", e => e.type === "conference", "¿Hay conferencias en", "Any conferences in"],
];

function examples(index, now) {
  const time = clock(new Date(now));
  // Older snapshots include courses in public training calendars without a flag.
  const course = /\b(cursos?|courses?|training|bootcamp|certifica[tc]i[oó]n|formaci[oó]n)\b/i;
  const candidates = index.events.filter(e => e.training !== true && e.title && e.title.length <= 48 && e.city && !e.online && !e.date_precision &&
    !course.test([e.type, e.title, e.url, e.register_url].join(" ")))
    .map(e => eventDetails(index, e, time))
    .filter(e => !e.source_stale && !["closed", "full", "cancelled"].includes(e.registration))
    .map(event => ({ event, until: deadline(event), link: publicLink(event.register_url) ?? publicLink(event.url) }))
    .filter(c => c.link && c.until > now)
    .sort((a, b) => a.until - b.until);
  const answers = [];
  const used = new Set();
  for (const [topic, matches, es, en] of prompts) {
    const result = candidates.find(c => matches(c.event) && !used.has(c.event.title));
    if (!result) continue;
    const { event, until, link } = result;
    used.add(event.title);
    const when = lang => new Date(until).toLocaleDateString(lang, {
      weekday: "long", month: "long", day: "numeric", timeZone: zone(event),
    });
    const hour = event.start.includes("T") ? new Date(until).toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone(event),
    }) : "";
    const date = when("es-ES") + (hour ? " a las " + hour : "");
    const english = when("en-GB") + (hour ? " at " + hour : "");
    const title = `<a href="${escape(link)}" target="_blank" rel="noopener noreferrer">${escape(event.title)}<svg class="icon external" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M6 5h13v13"/></svg></a>`;
    answers.push(`<div class="exchange" data-topic="${topic}" data-until="${until}" inert>
          <h2>${text(es + " " + event.city + "?", en + " " + event.city + "?")}</h2>
          <p>${text("Sí. El " + date + " empieza", "Yes.")} ${title}${text(".", " starts on " + english + ".")}</p>
        </div>`);
  }
  return answers.join("\n        ");
}

// The combined index count includes courses. Older snapshots have no breakdown.
export function eventCount(index) {
  return index.counts?.events ?? index.events.filter(event => event.training !== true).length;
}

export function landing(template, index, { now = Date.now(), stars } = {}) {
  let html = template.replace("<!-- facts -->", () => facts(eventCount(index), index.communities?.length, index.generated_at))
    .replace("<!-- examples -->", () => examples(index, now));
  if (Number.isSafeInteger(stars) && stars >= 10) {
    const format = lang => stars.toLocaleString(lang, { notation: "compact", maximumFractionDigits: 0 });
    html = html.replace("data-stars hidden>", `data-stars="${stars}" data-en="${format("en-GB")}">${format("es-ES")}`);
  }
  return html;
}

// Localise the same text nodes as the existing ?lang=en switch, also when JS
// is disabled. Attribute values and text have already been HTML-escaped.
export function english(html) {
  return html.replace('<html lang="es">', '<html lang="en">')
    .replace(/ content="[^"]*" data-en="([^"]*)">/g, ' content="$1">')
    .replace(/href="[^"]*" data-en-href="([^"]*)"/g, 'href="$1"')
    .replace('rel="canonical" href="https://spaintechevents.com/"', 'rel="canonical" href="https://spaintechevents.com/en/"')
    .replace(/ data-en="([^"]*)">[^<]*/g, ">$1")
    .replace('aria-label="Idioma"', 'aria-label="Language"')
    .replace('aria-label="Ejemplo de conversación"', 'aria-label="Sample conversation"')
    .replace('title="Muse de Meta"', 'title="Muse from Meta"')
    .replace('hreflang="es" aria-current="true"', 'hreflang="es"')
    .replace('<a lang="en" hreflang="en"', '<a lang="en" hreflang="en" aria-current="true"')
    .replace('href="/privacidad/"', 'href="/en/privacy/"')
    .replace('id="brand" href="/"', 'id="brand" href="/en/"');
}
