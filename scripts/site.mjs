// The landing page only explains how to connect. The server reads its own
// snapshot when a tool is called, including links to individual results.
import { cpSync, copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dest = process.argv[2] ?? join(root, "_site/public");
const data = join(root, "data/events.json");
const index = JSON.parse(readFileSync(data, "utf8"));
if (!index.events?.length) throw new Error("Missing event data");
cpSync(join(root, "web"), dest, { recursive: true });
mkdirSync(join(dest, "api/v1"), { recursive: true });
copyFileSync(data, join(dest, "api/v1/events.json"));
console.log(dest);
