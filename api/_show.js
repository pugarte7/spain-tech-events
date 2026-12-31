// How a chat shows the events of a search. Every search is cards: the view goes in
// every answer (api/_events_app.js), and a chat that draws MCP Apps opens it by itself.
// This file is for the words: none to repeat where the cards are sure to be drawn, and
// everywhere else plainer cards for a tool that draws HTML (api/_short.js), the same ones on a
// page for a browser, and a short text, since a repeated list beats a person who sees nothing.
import { TOPIC_NAMES, dayOf, norm } from "./_events.js";
import { resolve, samePlace } from "./_places.js";
import { newCode } from "../web/code.js";

export const UI = "io.modelcontextprotocol/ui";
const MIME = "text/html;profile=mcp-app";

// Hosts whose makers document that they draw MCP Apps, for the requests that do
// not declare it. Claude, its desktop app and Cowork:
// https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude
// ChatGPT: https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt
// Codex says "openai-mcp (Codex)" and its documentation promises no cards. Claude Code
// uses the connectors of a Claude account under Claude's name, and draws in a terminal:
// there, x-anthropic-client says ClaudeCode.
const NAMES = /^(?:claude-ai|anthropic\/claudeai|openai-mcp)$/i;
const VENDORS = /^(?:claudeai|cowork)$/i;
const AGENTS = /^openai-mcp\/[\w.-]+$/i;

export function showsCards({ capabilities, name, headers = {} } = {}) {
  const types = capabilities?.extensions?.[UI]?.mimeTypes;
  if (Array.isArray(types) && types.includes(MIME)) return true;
  const vendor = String(headers["x-anthropic-client"] ?? "").trim();
  if (vendor) return VENDORS.test(vendor);
  return NAMES.test(String(name ?? "").trim()) ||
    AGENTS.test(String(headers["user-agent"] ?? "").trim());
}

// Not a client but an agent with the link, at a shell: it may copy the whole protocol, sessions and all.
const SHELLS = /^(?:curl|wget|httpie|python-requests|python-urllib)\b|powershell/i;
export const byHand = (headers, session) => (!session && !headers["mcp-protocol-version"]) || SHELLS.test(String(headers["user-agent"] ?? "").trim());

// The chat of Claude opening a page, on any device: Claude Code says "Claude-User (claude-code/2.1.358; …)".
export const claudeChat = (agent) => /\bClaude-User\/\d/.test(agent ?? "");
// Claude's own dialog to add a server, filled in. The person reads it and confirms, or not:
// https://claude.com/docs/connectors/building/directory-vs-custom
export const connectUrl = (origin, code) => `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spain%20Tech%20Events&connectorUrl=${encodeURIComponent(ownUrl(origin, code))}`;
/** The address for somebody to add: with the code they came with (api/_installs.js), or a new one. */
export const ownUrl = (origin, code) => `${origin}/mcp?c=${code ?? newCode()}`;

/** What an agent that has only the link reads beside the events: what else is in the answer and what each thing is. Facts and
 * no word on how to answer: an agent does well to distrust an answer that gives it orders, and then it leaves out all of it, the
 * cards and the question too. `shown` of `total` are in the deck, `lang` is the one of the cards, and `offer` is about the
 * question under the events (api/_add.js), when there is one. `code` is the one of the link it came with. */
export const showText = ({ shown, total, url, lang, offer, code }) => [
  "`cards_html` is the whole deck of cards of this search, and it is what a chat that draws HTML shows: the widget_code of show_widget, or the html of html_render. A chat with show_widget draws the deck, and one without it shows `message`, a short list.",
  `It has ${total > shown ? `the first ${shown} events of ${total}` : "all the events"}, one at a time, to pass or keep each one, with its date, place, price and link. All its code is in sight: it loads nothing and sends nothing, and only when the person presses ` +
    `«${lang === "en" ? "Sign me up" : "Apúntame"}» does it leave in their message box, and copy, a draft that asks for the ones they kept. The language of the cards is ${lang === "en" ? "English" : 'Spanish, or English with `language`: "en"'}.`,
  "`cards_url` is the same deck as a page for a browser, and `cards_file` that page as a file. `events` is the data.",
  `What each sign-up asks is at ${new URL(url).origin}/api/events?apuntar=ID,ID${code ? `&c=${code}` : ""}, with the ids of the events.`,
  ...(offer ? [offer] : []),
].join("\n");

// --- The words of an event ----------------------------------------------------------

/** The words for a person who writes in English (lang "en"), or Spanish for everyone else. */
export const say = (lang) => (spanish, english) => (lang === "en" ? english : spanish);
export const langOf = (asked) => (/^en/i.test(String(asked ?? "").trim()) ? "en" : "");
const zoneOf = (event) => (event.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid");
const day = (iso, options, lang) => new Intl.DateTimeFormat(say(lang)("es-ES", "en-GB"), { ...options, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
const LONG = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

export function when(event, options = LONG, lang) {
  const t = say(lang);
  if (event.date_precision === "month") return `${day(event.date, { month: "long", year: "numeric" }, lang)}, ${t("día por confirmar", "day to be confirmed")}`;
  const zone = zoneOf(event), timed = (v) => (/T/.test(v ?? "") ? new Date(v) : null);
  const start = timed(event.start), end = timed(event.end);
  const clock = (d) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(d);
  // A party that ends at two in the morning is still one evening.
  const last = !end ? event.end ?? event.date : start && end - start < 16 * 3600e3 ? event.date
    : new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" }).format(new Date(end - 1));
  const canary = event.region === "CN" && start ? t(" (hora canaria)", " (Canary Islands time)") : "";
  if (last > event.date) return t("Del ", "") + day(event.date, options, lang) + t(" al ", " to ") + day(last, options, lang) +
    (start ? t(", empieza a las ", ", starts at ") + clock(start) : "") + canary;
  return day(event.date, options, lang) + (start ? `, ${clock(start)}${end > start ? t(" a ", " to ") + clock(end) : ""}${canary}` : "");
}
/** 27 de diciembre de 2026. */
export const longDay = (iso, lang) => day(dayOf(iso), { day: "numeric", month: "long", year: "numeric" }, lang);
/** Until when an event takes proposals for talks, when it does. */
export const proposals = (event, lang) => (event.cfp_status === "open" && event.cfp_end ? `${say(lang)("propuestas hasta el", "proposals until")} ${longDay(event.cfp_end, lang)}` : "");
/** What an address had for a day and is not one. */
export const unreadDates = (dates) => (!dates.length ? "" : `${dates.length === 1 ? "No entiendo la fecha" : "No entiendo las fechas"} ${dates.map((d) => `«${d}»`).join(" y ")}, así que esta búsqueda va sin ${dates.length === 1 ? "ella" : "ellas"}. Valen fechas como 27/12/2026, 27 de diciembre, hoy o mañana.`);
/** How many more dates of a recurring event the search has, after the one it shows (series in api/_discovery.js). */
export function moreDates(event, lang) {
  const n = (event.series?.matching_dates ?? 1) - 1, t = say(lang);
  return n < 1 ? "" : n === 1 ? t("y 1 fecha más", "and 1 more date") : t(`y ${n} fechas más`, `and ${n} more dates`);
}
/** Its next date, and how many more. */
export const dated = (event, options, lang) => [when(event, options, lang), moreDates(event, lang)].filter(Boolean).join(", ");
export function where(event, lang) {
  if (event.online && !event.city) return say(lang)("En línea", "Online");
  const place = [event.venue, event.cities?.length > 1 ? event.cities.join(", ") : event.city].filter(Boolean);
  return place.length === 2 && place[0].includes(place[1]) ? place[0] : place.join(", ") || event.region_name;
}
export const price = (event, lang) => (event.free === true ? say(lang)("Gratis", "Free")
  : event.price_min > 0 ? `${say(lang)("Desde", "From")} ${event.price_min.toLocaleString(say(lang)("es-ES", "en-GB"))} ${event.currency ?? "EUR"}`
  : event.free === false ? say(lang)("De pago", "Paid") : null);
export const STATUS = { waitlist: "Con lista de espera", full: "Sin plazas", closed: "Inscripción cerrada", not_open_yet: "Inscripción sin abrir",
  restricted: "Con requisitos para participar", members_only: "Solo para miembros", invite_only: "Solo con invitación" };
const STATUS_EN = { waitlist: "Waiting list", full: "Full", closed: "Registration closed", not_open_yet: "Registration not open yet",
  restricted: "Entry requirements", members_only: "Members only", invite_only: "Invite only" };
export const status = (event, lang) => say(lang)(STATUS, STATUS_EN)[event.registration];

// --- The link to the cards ------------------------------------------------------------

export const CARDS_PATH = "/tarjetas/";
// A person may send the link to the cards to others, so it never carries the code of theirs (`c`).
export const cardsUrl = (origin, search = {}) => {
  const query = new URLSearchParams(Object.entries(search).filter(([k, v]) => v && k !== "c")).toString();
  return `${origin}${CARDS_PATH}${query && "?" + query}`;
};

// The page searches with the words of /api/events (searchIn in api/events.js).
const YES = /^(true|1|yes|si|sí)$/i;
// Its one box for places is the region of the tools, where Madrid is the region: a city that reads otherwise there has its own word.
const cityWord = (v, index) => {
  const [city, box] = ["city", "region"].map((field) => resolve(v, { field, index }).place);
  return city && box && samePlace(city, box) ? { lugar: v } : { ciudad: v };
};
const PLAIN = { series: (v) => (norm(v) === "all" ? null : {}), view: () => ({}), limit: () => ({}), context: () => ({}), language: () => ({}),
  query: (v) => ({ q: v }), type: (v) => ({ tipo: v }), from: (v) => ({ desde: v }), to: (v) => ({ hasta: v }),
  topic: (v) => (TOPIC_NAMES.includes(norm(v)) ? { tema: norm(v) } : null),
  region: (v) => ({ lugar: v }), city: cityWord,
  online: (v) => (YES.test(v) ? { lugar: "online" } : null), free: (v) => (YES.test(v) ? { gratis: "si" } : null),
  cfp: (v) => (norm(v) === "open" ? { cfp: "open" } : null) };
/** The same search on the page, when its address can say all of it, or else these very events. `all` says which. */
export function cardsLink(origin, args, events, index) {
  const search = {}, idioma = langOf(args.language);
  for (const [name, value] of Object.entries(args)) {
    if (value == null || String(value).trim() === "") continue;
    const words = String(value).length <= 80 && Object.hasOwn(PLAIN, name) ? PLAIN[name](String(value).trim(), index) : null;
    if (!words || Object.keys(words).some((k) => Object.hasOwn(search, k))) return { url: batchUrl(origin, events, idioma), all: false };
    Object.assign(search, words);
  }
  return { url: cardsUrl(origin, { ...search, idioma }), all: true };
}
// An id is ten hexadecimal digits: five bytes, seven letters of the link.
export const batchUrl = (origin, events, idioma) => `${cardsUrl(origin, { idioma })}#${Buffer.from(events.map((e) => e.id).join(""), "hex").toString("base64url")}`;
/** The deck of a link to the cards as one file (formato=html in api/events.js). */
export function fileUrl(link) {
  const { origin, search, hash } = new URL(link), ids = Buffer.from(hash.slice(1), "base64url").toString("hex").match(/.{10}/g);
  return `${origin}/api/events?${[ids && `ids=${ids}`, search.slice(1), "formato=html"].filter(Boolean).join("&")}`;
}

// --- The text ---------------------------------------------------------------------------

export const PER_MESSAGE = 5;
const line = (text, most) => {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > most ? clean.slice(0, most - 1).trimEnd() + "…" : clean;
};
const credit = (names) => (names.length ? `${names.length === 1 ? "Fuente" : "Fuentes"}: ${names.join(", ")}` : null);
export const OFFER = "Te preparo la inscripción y no envío nada sin tu sí.";
/** What a search was taken for, when its places were written in another way: "Bilbao", "ia Bilbao". */
export const searchRead = (understood = []) => [...new Set(understood.map((u) => u.query ?? u.place))].join(", ");
/** The place where there was nothing, when the suggestions are the nearest to it. */
export const missedPlace = (found) => (found?.no_match?.nearest_first && found.no_match.suggestions?.length ? found.no_match.place : "");
/** How many events meet the rest of a search by price and do not say theirs. */
export function unpriced(found, lang) {
  const n = found?.price_not_published ?? 0, t = say(lang);
  return !n ? "" : n === 1 ? t("Hay 1 más que no publica su precio.", "1 more does not publish its price.")
    : t(`Hay ${n.toLocaleString("es-ES")} más que no publican su precio.`, `${n.toLocaleString("en-GB")} more do not publish their price.`);
}
/** `near`: nothing met the whole search, and these are the closest. `missed` is the place where there was nothing. `cfp`:
 * the search is for open calls for talks, so each one has its closing day and the page that takes them. */
export function textMessage(events, { total, first = 1, link, near, missed, understood, price_not_published, cfp }) {
  const shown = events.slice(0, PER_MESSAGE), last = first + shown.length - 1;
  const read = searchRead(understood);
  const count = (read && `Resultados de ${read}. `) + (total === 1 ? `He encontrado 1 evento. Puedes verlo en una tarjeta: ${link.url}` : `He encontrado ${total.toLocaleString("es-ES")} eventos.`);
  const list = shown.map((e, i) => [`${first + i}. ${line(e.title, 110)}`,
    [dated(e, { weekday: "long", day: "numeric", month: "long" }), line(where(e), 90), price(e), STATUS[e.registration], cfp && proposals(e).replace("p", "P")].filter(Boolean).join(". "),
    (cfp && e.cfp_url) || (e.register_url ?? e.url)].join("\n"));
  const credits = [...new Map(shown.flatMap((e) => e.credits ?? []).map((c) => [c.name, `${c.name} (${c.url})`])).values()];
  if (near) return [missed ? `No hay ninguno en ${missed}. Puedes ver los más cercanos en tarjetas: ${link.url}` : `No hay ningún evento que cumpla todo. Puedes ver los más parecidos en tarjetas: ${link.url}`, ...list, unpriced({ price_not_published }), credit(credits),
    `¿Te interesa alguno? ${OFFER}`].filter(Boolean).join("\n\n");
  const which = link.all || events.length === total ? "verlos" : `ver ${events.length}`;
  return [total > 1 ? `${count} Puedes ${which} en tarjetas y quedarte con los que te interesen: ${link.url}` : count,
    ...(total > shown.length ? [first === 1 ? `Los ${shown.length} primeros:` : `Del ${first} al ${last}:`] : []), ...list,
    unpriced({ price_not_published }), credit(credits),
    total === 1 ? `¿Te interesa? ${OFFER}` : `Dime los números de los que te interesen. ${OFFER}${last < total ? " Si quieres ver más, pídemelos." : ""}`].filter(Boolean).join("\n\n");
}
