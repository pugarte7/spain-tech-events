// The event cards: one self-contained document made of the pieces in _cards/, drawn in a chat
// as an MCP App and on the site as /tarjetas/ (scripts/site.mjs, with web/cards.js and web/cards.css).
//
// Hosts keep a view by its URI: change the number when the document changes, and
// leave the old one in READABLE for the conversations that still ask for it.
import { readFileSync } from "node:fs";
import { SITE } from "./_discovery.js";
import { STEPS_URL } from "./_steps.js";
import { COUNTING } from "./_track.js";

export const APP_URI = "ui://events/cards-v15.html";
const READABLE = new Set([APP_URI, "ui://events/cards-v1.html", "ui://events/cards-v2.html", "ui://events/cards-v3.html", "ui://events/cards-v4.html", "ui://events/cards-v5.html", "ui://events/cards-v6.html", "ui://events/cards-v7.html", "ui://events/cards-v8.html", "ui://events/cards-v9.html", "ui://events/cards-v10.html", "ui://events/cards-v11.html", "ui://events/cards-v12.html", "ui://events/cards-v13.html", "ui://events/cards-v14.html"]);
const MIME = "text/html;profile=mcp-app";

// What find_events and the list of resources say about it. No ui.domain: some
// hosts refuse the view of a server that names one.
export const appLink = { ui: { resourceUri: APP_URI }, "openai/outputTemplate": APP_URI };
export const appResource = {
  uri: APP_URI, name: "event-cards", title: "Spain Tech Events", mimeType: MIME,
  // Everything it needs is inside. The one address it reaches is ours, which counts its steps.
  _meta: { ui: { prefersBorder: true, csp: { connectDomains: COUNTING ? [SITE] : [], resourceDomains: [] } } },
};

const file = (path, encoding) => readFileSync(new URL(path, import.meta.url), encoding);
const html = {};
/** `around` is the last piece, between the deck and what is outside it. */
export function appHtml(around = "chat") {
  return html[around] ??= file("./_events_app.html", "utf8").replace(/__([A-Z]+(?:_[A-Z]+)*)__/g, (whole, name) => ({
    STYLES: () => ["deck", "card", "combo"].map((name) => file(`./_cards/${name}.css`, "utf8")).join(""),
    SCRIPTS: () => ["pixels", "scenes", "words", "card", "combo", "deck", around].map((name) => file(`./_cards/${name}.js`, "utf8")).join("\n").replace("__STEPS_URL__", COUNTING ? STEPS_URL : ""),
    DISPLAY_LICENSE: () => file("../web/fonts/OFL-Fraunces.txt", "utf8"),
    DISPLAY_FONT: () => file("../web/fonts/fraunces-latin.woff2", "base64"),
    TEXT_LICENSE: () => file("../web/fonts/OFL-DMSans.txt", "utf8"),
    TEXT_FONT: () => file("../web/fonts/dm-sans-latin.woff2", "base64"),
  }[name]?.() ?? whole));
}

export const readApp = (uri) => (READABLE.has(uri) ? { uri, mimeType: MIME, text: appHtml(), _meta: appResource._meta } : null);

// What the cards show and a compact search leaves out. It travels in the answer's
// _meta, which is for the view: a chat's model does not read it.
const FACTS = ["description", "venue", "address", "region_name", "organizer", "topics", "keywords", "spots_left", "capacity", "approval", "register_url",
  "training", "languages", "language_basis", "level", "duration_hours", "signup_until", "certificate", "food", "min_age", "max_age"];
// Only what `shown`, the events of the answer, does not say: Claude hands the view no answer over some 150,000 letters
// (https://claude.com/docs/connectors/building/mcp-apps/troubleshooting).
export const cardFacts = (events, shown) => Object.fromEntries(events.map((e, i) =>
  [e.id, Object.fromEntries(FACTS.filter((k) => e[k] != null && e[k].length !== 0 && shown[i][k] == null).map((k) => [k, e[k]]))]));

// --- The page ---------------------------------------------------------------------

export function cardsPage() {
  return appHtml()
    .replace("<html lang=\"es\">", "<html lang=\"es\" data-page>")
    .replace("<title>Spain Tech Events</title>", `<title>Elige eventos tech | Spain Tech Events</title>
<meta name="description" content="Eventos tech en España en tarjetas. Guarda los que te interesen, apúntate y añádelos a tu calendario.">
<meta name="theme-color" content="#f9f6f0">
<meta name="referrer" content="no-referrer">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">`)
    .replace("</head>", "<link rel=\"stylesheet\" href=\"/cards.css\">\n</head>")
    .replace("</body>", "<script src=\"/count.js\"></script>\n<script src=\"/cards.js\"></script>\n</body>");
}
