// How a chat shows the events of a search: cards where it draws MCP Apps, and a
// short text everywhere else (a messaging app, a terminal, a client nobody knows).
// Unknown means text: a repeated list beats a person who sees nothing.
import { TOPIC_NAMES, norm, regionNamed } from "./_events.js";

const UI = "io.modelcontextprotocol/ui", MIME = "text/html;profile=mcp-app";

// Hosts whose makers document that they draw MCP Apps, for the requests that do
// not declare it. Claude, its desktop app and Cowork:
// https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude
// ChatGPT: https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt
// Codex says "openai-mcp (Codex)" and its documentation promises no cards.
const NAMES = /^(?:claude-ai|anthropic\/claudeai|openai-mcp)$/i;
const VENDORS = /^(?:claudeai|cowork)$/i;
const AGENTS = /^openai-mcp\/[\w.-]+$/i;

export function showsCards({ capabilities, name, headers = {} } = {}) {
  const types = capabilities?.extensions?.[UI]?.mimeTypes;
  if (Array.isArray(types) && types.includes(MIME)) return true;
  return NAMES.test(String(name ?? "").trim()) ||
    VENDORS.test(String(headers["x-anthropic-client"] ?? "").trim()) ||
    AGENTS.test(String(headers["user-agent"] ?? "").trim());
}

export const SHOW_CARDS = "The person sees these events as cards in the chat. They can save events, open sign-up links and add them to their " +
  "calendar. There is no need to list them again: a sentence is enough. If the person says they see no cards, list them as text with their links.";
export const SHOW_TEXT = "This chat shows text. `message` is a short numbered list ready to send, with each event's link, and it opens " +
  "with a link to the same events as cards on our site, where the person can choose with a finger and nothing is installed. " +
  "It is in Spanish: translate it if the person writes in another language, and keep names and links as they are. When the person " +
  "answers with numbers, they are positions in `events`, counted from `offset`: offer to sign them up, with registration_guide. The " +
  "message has the first five and `events` has the rest.";

// --- The words of an event ----------------------------------------------------------

const zoneOf = (event) => (event.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid");
const day = (iso, options) => new Intl.DateTimeFormat("es-ES", { ...options, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
const LONG = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

export function when(event, options = LONG) {
  const zone = zoneOf(event), timed = (v) => (/T/.test(v ?? "") ? new Date(v) : null);
  const start = timed(event.start), end = timed(event.end);
  const clock = (d) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(d);
  // A party that ends at two in the morning is still one evening.
  const last = !end ? event.end ?? event.date : start && end - start < 16 * 3600e3 ? event.date
    : new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" }).format(new Date(end - 1));
  const canary = event.region === "CN" && start ? " (hora canaria)" : "";
  if (last > event.date) return `Del ${day(event.date, options)} al ${day(last, options)}${start ? `, empieza a las ${clock(start)}` : ""}${canary}`;
  return day(event.date, options) + (start ? `, ${clock(start)}${end > start ? ` a ${clock(end)}` : ""}${canary}` : "");
}
export function where(event) {
  if (event.online && !event.city) return "En línea";
  const place = [event.venue, event.cities?.length > 1 ? event.cities.join(", ") : event.city].filter(Boolean);
  return place.length === 2 && place[0].includes(place[1]) ? place[0] : place.join(", ") || event.region_name;
}
export const price = (event) => (event.free === true ? "Gratis"
  : event.price_min > 0 ? `Desde ${event.price_min.toLocaleString("es-ES")} ${event.currency ?? "EUR"}`
  : event.free === false ? "De pago" : null);
export const STATUS = { waitlist: "Con lista de espera", full: "Sin plazas", closed: "Inscripción cerrada", not_open_yet: "Inscripción sin abrir",
  restricted: "Con requisitos para participar", members_only: "Solo para miembros", invite_only: "Solo con invitación" };

// --- The link to the cards ------------------------------------------------------------

export const CARDS_PATH = "/tarjetas/";
export const cardsUrl = (origin, search = {}) => {
  const query = new URLSearchParams(Object.entries(search).filter(([, v]) => v)).toString();
  return `${origin}${CARDS_PATH}${query && "?" + query}`;
};

// The page searches with the words of /api/events (searchIn in api/events.js).
const YES = /^(true|1|yes|si|sí)$/i;
const PLAIN = { series: () => ({}), view: () => ({}), limit: () => ({}), context: () => ({}),
  query: (v) => ({ q: v }), type: (v) => ({ tipo: v }), from: (v) => ({ desde: v }), to: (v) => ({ hasta: v }),
  topic: (v) => (TOPIC_NAMES.includes(norm(v)) ? { tema: norm(v) } : null),
  region: (v) => ({ lugar: v }), city: (v) => (regionNamed(norm(v)) ? { ciudad: v } : { lugar: v }),
  online: (v) => (YES.test(v) ? { lugar: "online" } : null), free: (v) => (YES.test(v) ? { gratis: "si" } : null) };
/** The same search on the page, when its address can say all of it, or else these very events. `all` says which. */
export function cardsLink(origin, args, events) {
  const search = {};
  for (const [name, value] of Object.entries(args)) {
    if (value == null || String(value).trim() === "") continue;
    const words = String(value).length <= 80 && Object.hasOwn(PLAIN, name) ? PLAIN[name](String(value).trim()) : null;
    if (!words || Object.keys(words).some((k) => Object.hasOwn(search, k))) return { url: batchUrl(origin, events), all: false };
    Object.assign(search, words);
  }
  return { url: cardsUrl(origin, search), all: true };
}
// An id is ten hexadecimal digits: five bytes, seven letters of the link.
const batchUrl = (origin, events) => `${origin}${CARDS_PATH}#${Buffer.from(events.map((e) => e.id).join(""), "hex").toString("base64url")}`;

// --- The text ---------------------------------------------------------------------------

export const PER_MESSAGE = 5;
const line = (text, most) => {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > most ? clean.slice(0, most - 1).trimEnd() + "…" : clean;
};
const credit = (names) => (names.length ? `${names.length === 1 ? "Fuente" : "Fuentes"}: ${names.join(", ")}` : null);
/** `near`: nothing met the whole search, and these are the closest. */
export function textMessage(events, { total, first = 1, link, near }) {
  const shown = events.slice(0, PER_MESSAGE), last = first + shown.length - 1;
  const count = total === 1 ? "He encontrado 1 evento." : `He encontrado ${total.toLocaleString("es-ES")} eventos.`;
  const list = shown.map((e, i) => [`${first + i}. ${line(e.title, 110)}`,
    [when(e, { weekday: "long", day: "numeric", month: "long" }), line(where(e), 90), price(e), STATUS[e.registration]].filter(Boolean).join(". "),
    e.register_url ?? e.url].join("\n"));
  const credits = [...new Map(shown.flatMap((e) => e.credits ?? []).map((c) => [c.name, `${c.name} (${c.url})`])).values()];
  if (near) return ["No hay ningún evento que cumpla todo. Estos son los más parecidos:", ...list, credit(credits),
    "¿Te interesa alguno? Puedo ayudarte a apuntarte."].filter(Boolean).join("\n\n");
  const which = link.all || events.length === total ? "verlos" : `ver ${events.length}`;
  return [total > 1 ? `${count} Puedes ${which} en tarjetas y quedarte con los que te interesen: ${link.url}` : count,
    ...(total > shown.length ? [first === 1 ? `Los ${shown.length} primeros:` : `Del ${first} al ${last}:`] : []), ...list,
    credit(credits),
    total === 1 ? "¿Te interesa? Puedo ayudarte a apuntarte." : `Dime los números de los que te interesen y te ayudo a apuntarte.${last < total ? " Si quieres ver más, pídemelos." : ""}`].filter(Boolean).join("\n\n");
}
