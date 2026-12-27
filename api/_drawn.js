// The events of a search as a piece of HTML that an agent hands to a tool that draws in its
// conversation, when it has only the link. Claude's show_widget takes it as widget_code, and
// T3 Code's html_render as html. It is a link to the cards and a script that puts the real deck
// in its place (api/_cards/widget.js).
//
// The agent writes it out letter by letter and the person waits for that, so it is short: the
// deck and its events come from the public repository, by way of the one address those frames
// let through. Single quotes, since the piece travels inside JSON.
import { readFileSync } from "node:fs";
import { appHtml } from "./_events_app.js";
import { inlineCards } from "./_inline.js";
import { say } from "./_show.js";

const REPO = "https://cdn.jsdelivr.net/gh/pugarte7/spain-tech-events@";
// The commit the deploy was made from (scripts/deploy_aws.sh). Without it, the piece that loads nothing.
let commit = null;
try { commit = /^[0-9a-f]{7,40}$/.exec(readFileSync(new URL("./_commit", import.meta.url), "utf8").trim())?.[0]; } catch {}

export const DRAWN_MAX = 50;
/** The first digits of an id that no other event of the index shares. */
function short(id, ids) {
  let n = 5;
  while (n < id.length && ids.some((other) => other !== id && other.startsWith(id.slice(0, n)))) n++;
  return id.slice(0, n);
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/'/g, "&#39;").replace(/</g, "&lt;");
/** What a person wrote may be in it: one line, no double quotes, and nothing long for the agent to copy. */
const said = (name, text) => (text && text.length <= 60 ? ` data-${name}='${esc(text.replace(/["\s]+/g, " "))}'` : "");
/** What the deck says above its cards: `read` is what the search was taken for, and `missed` the place that had none (api/_show.js). */
const told = ({ near, read, missed }) => (near ? said("near", missed) || " data-near" : said("read", read));

/** `url` has all of them as cards on the site, `total` is how many there are, `near` that none met the whole search, and
 * `lang` is "en" for a person who writes in English: a frame knows only the language of the computer. */
export function drawnCards(index, events, { total, url, near, read, missed, lang, at = commit }) {
  if (!at) return inlineCards(events, { total, all: url, lang });
  const ids = index.events.map((e) => e.id), shown = events.slice(0, DRAWN_MAX), t = say(lang);
  return `<div id='spain-tech-events' data-total='${total}'${told({ near, read, missed })}${lang === "en" ? " data-lang='en'" : ""} data-events='${shown.map((e) => short(e.id, ids)).join(" ")}'>` +
    `<a href='${esc(url)}' target='_blank'>${total === 1 ? t("Ver el evento en una tarjeta", "See the event as a card") : t(`Ver los ${total} eventos en tarjetas`, `See the ${total} events as cards`)}</a></div>` +
    `<script src='${REPO}${at}/api/_cards/widget.js'></script>`;
}

/** The same deck as one file with everything inside, for a chat that shows the HTML files its agent saves and lets no
 * script in from outside, as Antigravity does (https://antigravity.google/docs/commands/generative-ui). */
export function drawnFile(events, { total, url, lang, ...above }) {
  const given = JSON.stringify({ found: events, rest: url }).replace(/</g, "\\u003c");
  return appHtml("drawn")
    .replace("<main>", () => `<div id="spain-tech-events" data-total="${total}"${told(above)}${lang === "en" ? ' data-lang="en"' : ""}>\n<main>`)
    .replace("</main>", () => `</main>\n</div>\n<script>Object.assign(document.getElementById("spain-tech-events"), ${given});</script>`);
}
