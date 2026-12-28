// The deck for an agent that has only the link: Claude and ChatGPT in a browser, which open the link the person
// pasted and can do nothing else, and any agent that makes a POST. It copies this piece word by word into the tool
// that draws in its chat, such as Claude's show_widget or T3 Code's html_render.
//
// So the piece is whole, with all it does in sight and nothing to load, and it is short. One that loaded its script
// from a public network was drawn by 1 of 20 agents that opened the page, and by this one 19 were. In a POST it made an
// agent distrust the whole answer, events included, and it was right to. Without its script, this is a list of cards.
import { dated, price, proposals, say, status, where } from "./_show.js";

export const PER_DECK = 10;
// The names and colours of the cards (api/_cards/words.js and scenes.js).
export const KINDS = { hackathon: ["Hackathon", "#ff9564"], meetup: ["Meetup", "#00ccfa"], networking: ["Networking", "#ffda65"],
  conference: ["Conferencia", "#ff8fd8", "Conference"], workshop: ["Taller", "#9ab4ff", "Workshop"], competition: ["Competición", "#7fe4ac", "Competition"], talk: ["Charla", "#d0adff", "Talk"],
  tedx: ["TEDx", "#ff9286"], course: ["Curso", "#c5e86c", "Course"], event: ["Evento", "#54e0c3", "Event"] };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `.ste { max-width: 380px; margin: 0 auto; font: 16px/1.4 system-ui, sans-serif }
.ste article { margin: 0 0 14px; border: 3px solid #3d2b21; border-radius: 20px; overflow: hidden; background: #fff; color: #3d2b21 }
.ste header { padding: 16px 20px; border-bottom: 3px solid; background: var(--c) }
.ste header b { font: 700 28px/1 ui-monospace, monospace; text-transform: uppercase }
.ste h3 { margin: 10px 0 0; font: 400 22px/1.2 Georgia, serif; color: inherit }
.ste p { margin: 14px 20px }
.ste article a { color: inherit }
.ste nav { display: flex; gap: 8px }
.ste nav[hidden] { display: none }
.ste button { flex: 1; min-height: 48px; padding: 0 4px; border: 3px solid #3d2b21; border-radius: 14px; background: #fff; color: #3d2b21; font: 600 16px system-ui, sans-serif; cursor: pointer }
.ste button:active { transform: scale(.97) }`;

// No tag can come back in a name, whatever a reader does with the entities of a page.
const cut = (s, most) => esc((s.length > most ? s.slice(0, most - 1).trimEnd() + "…" : s).replace(/\s+/g, " ").trim().replace(/</g, "‹").replace(/>/g, "›"));
const SHORT = { weekday: "short", day: "numeric", month: "short" };

function card(event, lang, cfp) {
  const t = say(lang), [kind, color, english = kind] = KINDS[event.training ? "course" : event.type] ?? KINDS.event;
  const url = [cfp && event.cfp_url, event.register_url, event.url].find((u) => /^https?:\/\//i.test(u));
  return `<article id="${event.id}" style="--c:${color}"><header><b>${t(kind, english)}</b><h3>${cut(event.title, 110)}</h3></header>` +
    `<p><b>${esc(dated(event, SHORT, lang))}</b><br>${cut(where(event, lang) ?? t("Sin sitio", "No place given"), 80)}</p>` +
    `<p>${esc([price(event, lang) ?? t("Sin precio publicado", "No price published"), status(event, lang)?.toLowerCase(), cfp && proposals(event, lang)].filter(Boolean).join(", "))}${url ? ` · <a href="${esc(url)}" target="_blank">${cfp && event.cfp_url ? t("Proponer una charla", "Submit a talk") : t("Ver la web", "Website")}</a>` : ""}</p></article>`;
}

// One card at a time: pass it or keep it, and at the end the kept ones and the way to sign up.
const script = (t, signup) => `const deck = document.querySelector(".ste"), cards = [...deck.querySelectorAll("article")], kept = new Set();
const [pass, keep, done] = deck.querySelectorAll("button");
let at = 0, list = false;
function show() {
  const left = at < cards.length;
  if (!left) list = true;
  cards.forEach((card, i) => { card.hidden = list ? !kept.has(card) : i !== at; });
  keep.hidden = list;
  pass.hidden = list && !left && kept.size > 0;
  done.hidden = list && !kept.size;
  pass.textContent = !list ? "${t("Paso", "Pass")}" : left ? "${t("Seguir viendo", "Keep looking")}" : "${t("Volver a empezar", "Start again")}";
  done.textContent = list ? "${t("Apúntame", "Sign me up")}" : "${t("Guardados", "Saved")} (" + kept.size + ")";
}
pass.onclick = () => { if (!list) at++; else { list = false; at %= cards.length; } show(); };
keep.onclick = () => { kept.add(cards[at++]); show(); };
done.onclick = async () => {
  if (!list) { list = true; return show(); }
  const words = "${t("Apúntame a estos eventos", "Sign me up for these events")}: ${esc(signup)}" + [...kept].map((card) => card.id).join(",") +
    "\\n${t("Rellena cada inscripción, enséñamela y envíala solo cuando te diga que sí.", "Fill in each sign-up, show it to me and send it only when I say yes.")}";
  const copy = navigator.clipboard?.writeText(words).then(() => true, () => false);
  if (window.sendPrompt) sendPrompt(words);
  const copied = await copy;
  done.textContent = window.sendPrompt ? "${t("Escrito en el chat: envíalo", "Written in the chat: send it")}" : copied ? "${t("Copiado: pégalo en el chat", "Copied: paste it in the chat")}" : words;
};
deck.querySelector("nav").hidden = false;
show();`;

/** `all` is the address of the whole search as cards, and `total` how many it has. */
export function shortDeck(events, { total, all, lang, cfp }) {
  const shown = events.slice(0, PER_DECK), t = say(lang);
  return [`<style>\n${CSS}\n</style>`, `<div class="ste">`, ...shown.map((e) => card(e, lang, cfp)),
    `<nav hidden><button>${t("Paso", "Pass")}</button><button>♥ ${t("Guardar", "Save")}</button><button>${t("Guardados", "Saved")}</button></nav>`,
    ...(total > shown.length ? [`<p><a href="${esc(all)}" target="_blank">${t("Ver los", "See all")} ${total.toLocaleString(t("es-ES", "en-GB"))}</a></p>`] : []),
    "</div>", `<script>\n${script(t, new URL("/api/events?apuntar=", all).href)}\n</script>`].join("\n");
}
