// The events of a search as a piece of HTML that a chat draws by itself, for an agent
// that only has the link and takes no script from outside. The deck is in api/_drawn.js.
// Claude on the web and on the desktop draws HTML in the conversation, and so does
// ChatGPT. Claude's apps for phones do not:
// https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork
// https://help.openai.com/en/articles/20001275-agentic-tools-in-chatgpt
//
// The agent copies it out word by word, so it is short: no script, no address to load
// from and no page around it, since the chat puts its own.
import { price, say, status, when, where } from "./_show.js";

const PER_CHAT = 8;
// The names and colours of the cards (api/_cards/words.js and scenes.js).
export const KINDS = { hackathon: ["Hackathon", "#ff9564"], meetup: ["Meetup", "#00ccfa"], networking: ["Networking", "#ffda65"],
  conference: ["Conferencia", "#ff8fd8", "Conference"], workshop: ["Taller", "#9ab4ff", "Workshop"], competition: ["Competición", "#7fe4ac", "Competition"], talk: ["Charla", "#d0adff", "Talk"],
  tedx: ["TEDx", "#ff9286"], course: ["Curso", "#c5e86c", "Course"], event: ["Evento", "#54e0c3", "Event"] };

const CSS = ".ste{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;font:15px/1.4 system-ui,sans-serif}" +
  ".ste a{display:flex;flex-direction:column;gap:6px;padding:0 14px 14px;border:2px solid;border-radius:16px;overflow:hidden;background:#fff;color:#291e27;text-decoration:none}" +
  ".ste i{margin:0 -14px 6px;padding:6px 14px;background:var(--c);border-bottom:2px solid;font-style:normal;font-weight:600}" +
  ".ste b{font:400 20px/1.2 Georgia,serif}.ste em{margin-top:auto;font-style:normal;font-weight:600}" +
  "@media(max-width:480px){.ste{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:78%;overflow-x:auto;scroll-snap-type:x mandatory}.ste a{scroll-snap-align:start}}";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cut = (s, most) => (s.length > most ? s.slice(0, most - 1).trimEnd() + "…" : s);
const SHORT = { weekday: "short", day: "numeric", month: "short" };

function card(event, number, lang) {
  const t = say(lang), [kind, color, english = kind] = KINDS[event.training ? "course" : event.type] ?? KINDS.event;
  const url = [event.register_url, event.url].find((u) => /^https?:\/\//i.test(u));
  return `<a${url ? ` href="${esc(url)}" target="_blank"` : ""} style="--c:${color}"><i>${number}. ${t(kind, english)}</i><b>${esc(cut(event.title.replace(/\s+/g, " ").trim(), 80))}</b>` +
    `<span>${esc(when(event, SHORT, lang))}</span><span>${esc(cut(where(event, lang) ?? t("Sin sitio", "No place given"), 60))}</span>` +
    `<em>${esc([price(event, lang) ?? t("Sin precio publicado", "No price published"), status(event, lang)?.toLowerCase()].filter(Boolean).join(", "))}</em></a>`;
}

/** `all` is the address of the whole search as cards, and `total` how many it has. Numbered as the list is, from `first`,
 * since there is no script to choose with: the person answers with a number. */
export function inlineCards(events, { total, all, first = 1, lang }) {
  const shown = events.slice(0, PER_CHAT), t = say(lang);
  return [`<style>${CSS}</style>`, `<div class="ste">`, ...shown.map((e, i) => card(e, first + i, lang)),
    ...(total > shown.length ? [`<a href="${esc(all)}" target="_blank" style="--c:#fffdf8"><i>${total.toLocaleString(t("es-ES", "en-GB"))} ${t("eventos", "events")}</i><b>${t("Verlos todos", "See them all")}</b></a>`] : []),
    "</div>"].join("\n");
}
