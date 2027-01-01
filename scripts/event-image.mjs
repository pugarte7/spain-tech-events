// The preview of an event, for the chats and networks where its page is shared: 1200 by 630, with the
// drawing and the colour of its kind, its title, its day and its place.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { card } from "./card-words.mjs";

const file = path => fileURLToPath(new URL(path, import.meta.url));
const FONTS = { Fraunces: file("fonts/fraunces.ttf"), "DM Sans": file("fonts/dm-sans.ttf") };
const INK = "#291e27", PAPER = "#faf6ee", MUTED = "#70635d";
const bit = readFileSync(file("../web/bit.png"), "base64");

/** How wide each letter is, in ems: the table every TrueType font has. A letter that is not there has no width. */
function widths(path) {
  const b = readFileSync(path), at = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) at[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(at.head + 18), metrics = b.readUInt16BE(at.hhea + 34);
  const cmap = at.cmap + b.readUInt32BE(at.cmap + 8), segments = b.readUInt16BE(cmap + 6) / 2, letters = new Map();
  if (b.readUInt16BE(cmap) !== 4) throw new Error(`Unexpected cmap in ${path}`);
  for (let s = 0; s < segments; s++) {
    const part = n => cmap + 14 + s * 2 + n * segments * 2 + (n ? 2 : 0);
    const end = b.readUInt16BE(part(0)), start = b.readUInt16BE(part(1)), delta = b.readUInt16BE(part(2)), range = b.readUInt16BE(part(3));
    for (let c = start; c <= end && c < 0xffff; c++) {
      const id = range ? b.readUInt16BE(part(3) + range + (c - start) * 2) : c;
      const glyph = id && (id + delta) % 65536;
      if (glyph) letters.set(c, b.readUInt16BE(at.hmtx + Math.min(glyph, metrics - 1) * 4) / em);
    }
  }
  return letters;
}
const LETTERS = Object.fromEntries(Object.entries(FONTS).map(([name, path]) => [name, widths(path)]));

// Emoji and the few letters the fonts lack are left out.
const drawable = (text, font) => [...text.normalize("NFC")].filter(c => LETTERS[font].has(c.codePointAt(0))).join("").replace(/\s+/g, " ").trim();
const width = (text, font, size, spacing = 0) => [...text].reduce((sum, c) => sum + LETTERS[font].get(c.codePointAt(0)) * size + spacing, 0);
const cut = (text, fits) => {
  while (text && !fits(text + "…")) text = text.replace(/\s*\S\s*$/u, "");
  return text.replace(/[\s,.;:·|–-]+$/, "") + "…";
};

function lines(text, fits) {
  const out = [""];
  for (const word of text.split(" ")) {
    const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (fits(longer)) out[out.length - 1] = longer;
    else if (out.at(-1)) out.push(word);
    else out[0] = word;
  }
  return out;
}
const LEFT = 402, ROOM = 738;
const SIZES = [[88, 3], [78, 3], [68, 4], [60, 5], [52, 5]];
function heading(title) {
  const text = drawable(title, "Fraunces");
  for (const [size, most] of SIZES) {
    const fits = line => width(line, "Fraunces", size, -.025 * size) <= ROOM, all = lines(text, fits);
    if (all.length <= most && all.every(fits)) return { size, all };
    if (size === SIZES.at(-1)[0]) return { size, all: all.slice(0, most).map((line, i) => (fits(line) && (i < most - 1 || all.length <= most) ? line : cut(line, fits))) };
  }
}
const esc = card.es.esc;
const words = (text, x, y, size, fill, font = "DM Sans") => `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}"${font === "Fraunces" ? ` letter-spacing="${-.025 * size}"` : ""}>${esc(text)}</text>`;
/** A drawing of the cards at whole pixels, so its squares stay sharp. */
function placed(svg, x, y, most) {
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number), scale = Math.floor(Math.min(most.width / w, most.height / h));
  return `<g transform="translate(${x - w * scale / 2} ${y - h * scale / 2}) scale(${scale})" shape-rendering="crispEdges">${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
}

export function eventSvg(event, lang) {
  const says = card[lang], type = says.typeOf(event), [color, drawing] = says.SCENES[type];
  const { size, all } = heading(says.titleOf(event)), step = Math.round(size * 1.08);
  const fits = line => width(line, "DM Sans", 34) <= ROOM;
  const line = text => { const whole = drawable(text, "DM Sans"); return fits(whole) ? whole : cut(whole, fits); };
  const { city, full } = says.place(event), below = 78 + size * .72 + (all.length - 1) * step + 72;
  const where = [city || full, !event.discount && says.price(event),
    event.signup === "waitlist" && (lang === "es" ? "Lista de espera" : "Waiting list")].filter(Boolean).join(" · ");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${PAPER}"/><rect width="336" height="630" fill="${color}"/><rect x="336" width="6" height="630" fill="${INK}"/>
${placed(says.pixelWord(says.named(says.TYPES, type)).replace("currentColor", INK), 168, 118, { width: 264, height: 66 })}
${placed(says.scene(drawing), 168, 345, { width: 240, height: 264 })}
${all.map((text, i) => words(text, LEFT, Math.round(78 + size * .72 + i * step), size, INK, "Fraunces")).join("\n")}
${words(line(says.when(event)), LEFT, Math.round(below), 34, INK)}
${words(line(where), LEFT, Math.round(below) + 48, 34, MUTED)}
<image x="${LEFT - 6}" y="516" width="64" height="64" image-rendering="optimizeSpeed" xlink:href="data:image/png;base64,${bit}"/>
${words("Spain Tech Events", LEFT + 70, 560, 32, INK, "Fraunces")}
${words("Sarao · CC BY 4.0", 952, 558, 22, MUTED)}
</svg>`;
}

/** Its address changes with what it shows, so no network keeps an old one. */
export function eventImage(event, lang) {
  const svg = eventSvg(event, lang);
  return { svg, path: `/img/${createHash("sha256").update(svg).digest("hex").slice(0, 20)}.png` };
}

/** Draws them, several at a time. Only the build that is published needs them. */
export async function drawImages(images, dest) {
  const { renderAsync } = await import("@resvg/resvg-js");
  const options = { font: { fontFiles: Object.values(FONTS), loadSystemFonts: false } }, left = [...new Map(images.map(i => [i.path, i])).values()];
  mkdirSync(join(dest, dirname(left[0]?.path ?? "/img/")), { recursive: true });
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let image; (image = left.pop());) {
      writeFileSync(join(dest, image.path), (await renderAsync(image.svg, options)).asPng());
      // The same name is the same picture: with an old date, scripts/deploy_aws.sh uploads only the new ones.
      utimesSync(join(dest, image.path), 0, 0);
    }
  }));
}
