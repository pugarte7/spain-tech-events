// What the cards say and draw (api/_cards), for the pages and pictures made from the same events.
import { readFileSync } from "node:fs";

const source = ["pixels", "scenes", "words"].map(name => readFileSync(new URL(`../api/_cards/${name}.js`, import.meta.url), "utf8")).join("\n");
const read = lang => new Function(`${source}
es = ${lang === "es"};
return { SCENES, INKS, TYPES, LEVELS, LANGUAGES, SIGNUP, scene, pixelWord, named, typeOf, titleOf, plain, text, esc, upper, many, safe, hostOf, onDay, dates, when, place, price };`)();

export const card = { es: read("es"), en: read("en") };
