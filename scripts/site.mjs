// Bake a few expiring examples into the landing page. The full index stays
// on the server until an agent requests it.
import { cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cardsPage } from "../api/_events_app.js";
import { CARDS_PATH } from "../api/_show.js";
import { githubStars } from "../api/stars.js";
import { landing, english } from "./landing.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const dest = process.argv[2] ?? join(root, "_site/public");
const data = join(root, "data/events.json");
const index = JSON.parse(readFileSync(data, "utf8"));
if (!index.events?.length) throw new Error("Missing event data");
cpSync(join(root, "web"), dest, { recursive: true });
const stars = process.env.HOSTED === "1" ? await githubStars() : null;
const home = join(dest, "index.html");
const html = landing(readFileSync(home, "utf8"), index, { stars });
writeFileSync(home, html);
mkdirSync(join(dest, "en"), { recursive: true });
writeFileSync(join(dest, "en/index.html"), english(html));
mkdirSync(join(dest, CARDS_PATH), { recursive: true });
writeFileSync(join(dest, CARDS_PATH, "index.html"), cardsPage());
mkdirSync(join(dest, "api/v1"), { recursive: true });
copyFileSync(data, join(dest, "api/v1/events.json"));
const skills = join(dest, ".well-known/skills");
const name = "spain-tech-events";
const skill = join(root, "skills", name, "SKILL.md");
const description = readFileSync(skill, "utf8").match(/^description: (.+)$/m)[1];
mkdirSync(join(skills, name), { recursive: true });
copyFileSync(skill, join(skills, name, "SKILL.md"));
writeFileSync(join(skills, "index.json"), JSON.stringify({
  skills: [{ name, description, files: ["SKILL.md"] }],
}, null, 2) + "\n");
console.log(dest);
