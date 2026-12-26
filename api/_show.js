// How a chat shows the events of a search. Every search is cards: the view goes in
// every answer (api/_events_app.js), and a chat that draws MCP Apps opens it by itself.
// This file is for the words: none to repeat where the cards are sure to be drawn, and
// everywhere else the same cards for a tool that draws HTML (api/_drawn.js) or a browser,
// and a short text, since a repeated list beats a person who sees nothing.
import { TOPIC_NAMES, norm, regionNamed } from "./_events.js";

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

const NEXT = "Another subject, place, date or price is another search, and its events open as cards too.";
export const SHOW_CARDS = "The person already sees these events as cards in the chat. Every search opens them by itself, so there is " +
  "no list to write beside them and nothing to ask about them. Write one sentence, and offer in it to sign them up for the ones " +
  "they like: you fill in each form, show it to them and send it when they say yes. They save events in the cards and press the " +
  "button under Saved (Guardados), which writes you their ids, or tell you which ones. Then call event_registration with each id. " +
  `${NEXT} If they say they see no cards, list the events as text with their links.`;
/** What an agent whose chat may draw no MCP App reads first. It knows its own tools, so this says what goes with each:
 * a tool that draws, a chat that shows saved files, a browser, or text. The deck is `html` (api/_drawn.js). It is written
 * here, since agents that print an answer with a script leave out a field of HTML before they see that it is short, and
 * alone in cards_html, since others save the field they are told about as a page. Facts, and no orders where they can be
 * avoided, since an answer from an address the person pasted is read with care. `bare`: nobody but an agent with the link
 * reads it (byHand). */
export const showText = (html, url, bare) => (bare ? "The person sees these events"
  : "A chat that draws MCP Apps already shows these events as cards, by itself, and needs only one sentence. In any other, the person sees them") +
  " as a deck of cards, where a heart saves an event and a cross passes it. Each card already has the date, place, price and link of " +
  "its event, so a table or a list is no part of this answer: one sentence goes with the cards, and offers to sign the person up for " +
  "the ones they like. The tools an agent has say how it shows them, and the first of these that fits is the one:\n\n" +
  "1. It has a tool that draws HTML, such as show_widget or html_render: its chat shows what that tool draws. This HTML is the deck, " +
  "finished, with nothing to design. `cards_html` has it alone. Copied as it is, it is the widget_code of show_widget and the html " +
  "of html_render:" +
  `\n\n${html}\n\n` +
  "Its script is the one in our public repository, at the commit in its address, where it can be read, and cdn.jsdelivr.net is one of " +
  "the addresses show_widget takes scripts from. `cards_plain` is for a chat or an agent that takes no script: the same events as plain " +
  "HTML for the same tool, with nothing loaded from outside, but longer to copy and without the hearts or the button that signs up.\n" +
  "2. Its chat shows the HTML files it saves, such as Antigravity: the file at `cards_file` is the whole deck with everything inside, " +
  "and curl saves it as it is.\n" +
  `3. It has a shell and nothing that draws: \`open "${url}"\` on macOS, \`xdg-open\` on Linux or \`start\` on Windows opens the deck as a ` +
  "page in the person's own browser. A browser panel in the chat shows the same page.\n" +
  "4. It can draw and open nothing: `message` is ready to send, with that address first. It is in Spanish: translate it if the person " +
  "writes in another language, and keep names and links as they are.\n\n" +
  "When the person answers with numbers, they are positions in `events`, counted " +
  `from \`offset\`: sign them up, with registration_guide. ${NEXT} All of this works as it is, with nothing to install, add or ` +
  "connect, so there is nothing to offer about that.";

// --- The words of an event ----------------------------------------------------------

const zoneOf = (event) => (event.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid");
const day = (iso, options) => new Intl.DateTimeFormat("es-ES", { ...options, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
const LONG = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

export function when(event, options = LONG) {
  if (event.date_precision === "month") return `${day(event.date, { month: "long", year: "numeric" })}, día por confirmar`;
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
export const batchUrl = (origin, events) => `${origin}${CARDS_PATH}#${Buffer.from(events.map((e) => e.id).join(""), "hex").toString("base64url")}`;
/** The deck of a link to the cards as one file (formato=html in api/events.js). */
export function fileUrl(link) {
  const { origin, search, hash } = new URL(link), ids = Buffer.from(hash.slice(1), "base64url").toString("hex").match(/.{10}/g);
  return `${origin}/api/events?${ids ? `ids=${ids}` : search.slice(1)}${ids || search ? "&" : ""}formato=html`;
}

// --- The text ---------------------------------------------------------------------------

export const PER_MESSAGE = 5;
const line = (text, most) => {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > most ? clean.slice(0, most - 1).trimEnd() + "…" : clean;
};
const credit = (names) => (names.length ? `${names.length === 1 ? "Fuente" : "Fuentes"}: ${names.join(", ")}` : null);
export const OFFER = "Te preparo la inscripción y no envío nada sin tu sí.";
/** `near`: nothing met the whole search, and these are the closest. */
export function textMessage(events, { total, first = 1, link, near }) {
  const shown = events.slice(0, PER_MESSAGE), last = first + shown.length - 1;
  const count = total === 1 ? `He encontrado 1 evento. Puedes verlo en una tarjeta: ${link.url}` : `He encontrado ${total.toLocaleString("es-ES")} eventos.`;
  const list = shown.map((e, i) => [`${first + i}. ${line(e.title, 110)}`,
    [when(e, { weekday: "long", day: "numeric", month: "long" }), line(where(e), 90), price(e), STATUS[e.registration]].filter(Boolean).join(". "),
    e.register_url ?? e.url].join("\n"));
  const credits = [...new Map(shown.flatMap((e) => e.credits ?? []).map((c) => [c.name, `${c.name} (${c.url})`])).values()];
  if (near) return [`No hay ningún evento que cumpla todo. Puedes ver los más parecidos en tarjetas: ${link.url}`, ...list, credit(credits),
    `¿Te interesa alguno? ${OFFER}`].filter(Boolean).join("\n\n");
  const which = link.all || events.length === total ? "verlos" : `ver ${events.length}`;
  return [total > 1 ? `${count} Puedes ${which} en tarjetas y quedarte con los que te interesen: ${link.url}` : count,
    ...(total > shown.length ? [first === 1 ? `Los ${shown.length} primeros:` : `Del ${first} al ${last}:`] : []), ...list,
    credit(credits),
    total === 1 ? `¿Te interesa? ${OFFER}` : `Dime los números de los que te interesen. ${OFFER}${last < total ? " Si quieres ver más, pídemelos." : ""}`].filter(Boolean).join("\n\n");
}
