// Build the two homepages, the agendas and the cards from one local snapshot.
import { cpSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cardsPage } from "../api/_events_app.js";
import { canonicalCity } from "../api/_events.js";
import { CARDS_PATH } from "../api/_show.js";
import { githubStars } from "../api/stars.js";
import { EVENT_ID, eventPaths } from "../api/_discovery.js";
import { agendas } from "./agenda.mjs";
import { agendaHtml, trail } from "./agenda-html.mjs";
import { llms, revision, sitemap } from "./discovery.mjs";
import { eventHtml } from "./event-html.mjs";
import { drawImages, eventImage } from "./event-image.mjs";
import { landing, english } from "./landing.mjs";
import { privacyPages } from "./privacy.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const record = process.argv.includes("--record");
const dest = process.argv.slice(2).find(arg => !arg.startsWith("--")) ?? join(root, "_site/public");
const data = join(root, "data/events.json");
const historyFile = join(root, "data/search-pages.json");
const previous = JSON.parse(readFileSync(historyFile, "utf8"));
const now = new Date(), day = now.toISOString().slice(0, 10);
const history = {}, pairs = [], selections = {};
const index = JSON.parse(readFileSync(data, "utf8"));
if (!index.events?.length) throw new Error("Missing event data");
cpSync(join(root, "web"), dest, { recursive: true });
const stars = process.env.HOSTED === "1" ? await githubStars() : null;
function publish(path, html) {
  mkdirSync(join(dest, path), { recursive: true });
  writeFileSync(join(dest, path, "index.html"), html);
}
function publishPair(paths, render, indexable = true) {
  for (const [lang, path] of Object.entries(paths)) {
    const html = render(lang);
    if (history[path]) throw new Error(`Duplicate page ${path}`);
    history[path] = revision(html, previous[path], day);
    publish(path, html);
  }
  if (indexable) pairs.push(paths);
}
const html = landing(readFileSync(join(dest, "index.html"), "utf8"), index, { now: now.getTime(), stars });
publishPair({ es: "/", en: "/en/" }, lang => lang === "en" ? english(html) : html);
const pages = agendas(index, previous, { now });
for (const page of pages) {
  publishPair(page.path, lang => agendaHtml(page, pages, lang), page.indexable);
  selections[new URLSearchParams(page.search)] = page.rows.map(row => row.e.id);
}
// A local build may reuse a previous destination. Retire old pages, aliases
// and content-addressed previews there too. Never remove unrelated files.
for (const dir of ["evento", "en/event", "img"]) {
  const folder = join(dest, dir);
  if (!existsSync(folder)) continue;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && dir !== "img" && EVENT_ID.test(entry.name)) rmSync(join(folder, entry.name, "index.html"), { force: true });
    if (entry.isFile() && dir === "img" && /^[a-f0-9]{20}\.png$/.test(entry.name)) rmSync(join(folder, entry.name));
  }
}
// Only these rows have both the reviewed data and a current observation.
const images = [];
for (const { detail } of pages[0].rows) {
  if (!detail) continue;
  const paths = eventPaths(detail.id), city = canonicalCity(detail.city);
  for (const [lang, path] of Object.entries(paths)) {
    const event = lang === "en" && detail.en ? { ...detail, title: detail.en } : detail;
    const image = eventImage(event, lang);
    images.push(image);
    publish(path, eventHtml(event, lang, { trail: trail(pages, city, lang), image: image.path, generated: index.generated_at }));
  }
  pairs.push(paths);
}
if (process.env.HOSTED === "1" || process.argv.includes("--images")) await drawImages(images, dest);
writeFileSync(join(dest, "sitemap.xml"), sitemap(pairs, history));
writeFileSync(join(dest, "llms.txt"), llms(index));
copyFileSync(join(root, "data/NOTICES.md"), join(dest, "notices.txt"));
mkdirSync(join(dest, CARDS_PATH), { recursive: true });
writeFileSync(join(dest, CARDS_PATH, "index.html"), cardsPage());
for (const [path, page] of privacyPages()) {
  mkdirSync(join(dest, path), { recursive: true });
  writeFileSync(join(dest, path, "index.html"), page);
}
mkdirSync(join(dest, "api/v1"), { recursive: true });
copyFileSync(data, join(dest, "api/v1/events.json"));
writeFileSync(join(dest, "api/v1/agenda.json"), JSON.stringify(selections));
const skills = join(dest, ".well-known/skills"), SKILL_FILES = ["SKILL.md", "signing-up.md"];
const name = "spain-tech-events";
const skill = join(root, "skills", name, "SKILL.md");
const description = readFileSync(skill, "utf8").match(/^description: (.+)$/m)[1];
mkdirSync(join(skills, name), { recursive: true });
for (const file of SKILL_FILES) copyFileSync(join(root, "skills", name, file), join(skills, name, file));
writeFileSync(join(skills, "index.json"), JSON.stringify({
  skills: [{ name, description, files: SKILL_FILES }],
}, null, 2) + "\n");
// Only the index refresh records new routes. A preview or a test never edits source data.
if (record) writeFileSync(historyFile, JSON.stringify(history, null, 2) + "\n");
console.log(dest);
