// The landing page only explains how to connect. The server reads its own
// snapshot when a tool is called, including links to individual results.
import { cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { githubStars } from "../api/stars.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const dest = process.argv[2] ?? join(root, "_site/public");
const data = join(root, "data/events.json");
const index = JSON.parse(readFileSync(data, "utf8"));
if (!index.events?.length) throw new Error("Missing event data");
cpSync(join(root, "web"), dest, { recursive: true });
// Render the count even without JS on hosted deployments. Local builds stay offline.
if (process.env.HOSTED === "1") {
  const stars = await githubStars();
  if (stars !== null) {
    const home = join(dest, "index.html");
    writeFileSync(home, readFileSync(home, "utf8").replace("data-stars hidden>", `data-stars>${stars}`));
  }
}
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
