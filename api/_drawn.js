// The events of a search as one file with the whole deck inside, fonts included: what formato=html answers
// (api/events.js), for a chat that shows the HTML files its agent saves, as Antigravity does
// (https://antigravity.google/docs/commands/generative-ui).
import { appHtml } from "./_events_app.js";

export const DRAWN_MAX = 50;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/'/g, "&#39;").replace(/</g, "&lt;");
/** What a person wrote may be in it: one line, no double quotes, and nothing long. */
const said = (name, text) => (text && text.length <= 60 ? ` data-${name}='${esc(text.replace(/["\s]+/g, " "))}'` : "");
/** What the deck says above its cards: `read` is what the search was taken for, `missed` the place that had none, `quiet` how many
 * more do not publish their price, `unread` the dates it could not tell and `cfp` that it is for calls for talks (api/_show.js). */
const told = ({ near, read, missed, quiet, unread, cfp }) => (near ? said("near", missed) || " data-near" : said("read", read)) + (quiet ? ` data-quiet="${quiet}"` : "") + said("unread", unread) + (cfp ? " data-cfp" : "");

/** `total` is how many there are, `url` has all of them as cards on the site, `near` says that none met the whole search, and
 * `lang` is "en" for a person who writes in English: a frame knows only the language of the computer. */
export function drawnFile(events, { total, url, lang, ...above }) {
  const given = JSON.stringify({ found: events, rest: url }).replace(/</g, "\\u003c");
  return appHtml("drawn")
    .replace("<main>", () => `<div id="spain-tech-events" data-total="${total}"${told(above)}${lang === "en" ? ' data-lang="en"' : ""}>\n<main>`)
    .replace("</main>", () => `</main>\n</div>\n<script>Object.assign(document.getElementById("spain-tech-events"), ${given});</script>`);
}
