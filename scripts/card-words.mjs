// What the cards say and draw (api/_cards), for the pages and pictures made from the same events.
import { readFileSync } from "node:fs";

const source = ["pixels", "scenes", "words"].map(name => readFileSync(new URL(`../api/_cards/${name}.js`, import.meta.url), "utf8")).join("\n");
const read = lang => new Function(`${source}
es = ${lang === "es"};
return { SCENES, TYPES, scene, pixelWord, named, typeOf, titleOf, text, esc, onDay, dates, when, place, price };`)();

export const card = { es: read("es"), en: read("en") };
