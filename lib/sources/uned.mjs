// The UNED lists the activities of its sixty centres by subject. Its small
// centres are often the only technical training in towns such as A Rúa or Tudela.
import { dayOf } from "../classify.mjs";
import { municipality } from "../../api/_municipalities.js";
import { textOf } from "../html.mjs";
import { polite } from "../polite.mjs";
import { MONTHS } from "./confsites.mjs";
import { wanted } from "./symposium.mjs";

const SITE = "https://extension.uned.es";
const TOOLS = /\b(python|git|docker|power bi|linux|sql|claude|criptomonedas|programar|impresi[oó]n 3d|snooc)\b/i;
// Listed under computing, but about office work or for the general public.
const BASIC = /s[eé]nior|sin miedo|[eé]xito profesional/i;

/** "del 13 al 27 de enero de 2027", "del 15 de enero al 6 de febrero de 2027", "14 de enero de 2027" */
export function dates(text) {
  const found = text.match(/^(?:del )?(\d+)(?: de (\p{L}+)(?: de (20\d\d))?)?(?: al (\d+) de (\p{L}+) de (20\d\d))?$/u);
  if (!found) return null;
  const [, first, month, year, last, lastMonth, lastYear] = found;
  const day = (y, m, d) => MONTHS[m] && y ? `${y}-${String(MONTHS[m]).padStart(2, "0")}-${d.padStart(2, "0")}` : null;
  const start = day(year ?? lastYear, month ?? lastMonth, first), end = last ? day(lastYear, lastMonth, last) : start;
  return start && end && start <= end ? [start, end] : null;
}

export function activities(html, today) {
  if (!html.includes("listadoActividades")) throw new Error("Missing UNED calendar");
  return html.split('<div role="listitem"').slice(1).flatMap(card => {
    const read = name => textOf(card.match(new RegExp(`class="${name}[^>]*>([\\s\\S]*?)</(?:div|a)>`))?.[1] ?? "");
    const id = card.match(/\/actividad\/idactividad\/(\d+)/)?.[1], when = dates(read("fechaActividad"));
    const title = read("tituloActividad"), centre = read("etiquetaCentroActividad"), mode = read("modalidadActividad");
    if (!id || !title || !when || when[0] < today || BASIC.test(title) || !(wanted(title) || TOOLS.test(title))) return [];
    // Term-long courses are not events.
    if (Date.parse(when[1]) - Date.parse(when[0]) > 31 * 86_400_000) return [];
    const online = /^online$/i.test(mode), town = centre.replace(/^Aula (de )?/, "").replace(/^.* - (?=Valdepeñas)/, "");
    const place = municipality(town);
    return [{
      source:"uned", source_id:id, title, url:`${SITE}/actividad/idactividad/${id}`, start:when[0], end:when[1],
      timezone:"Europe/Madrid", online, city:online ? null : place?.name ?? null, region_hint:online ? null : place?.region ?? null,
      place_text:online ? null : centre, venue:online ? null : `UNED ${centre}`, organizer:`UNED ${centre}`, country:"ES",
      description:/ o presencial/i.test(mode) ? "Actividad de la UNED con asistencia presencial u online en directo." : `Actividad de la UNED, modalidad ${mode.toLowerCase()}.`,
      keywords:"informática", fallback_type:"workshop", trusted:true,
    }];
  });
}

export async function crawl(http, now) {
  const today = dayOf(now), web = polite(http), found = new Map();
  let last = 1;
  // Area 2 is computing: four pages in December 2026.
  for (let page = 1; page <= Math.min(last, 8); page++) {
    const html = await web.text(`${SITE}/indice/areas/2&pagina=${page}`);
    for (const event of activities(html, today)) found.set(event.source_id, event);
    last = Number(html.match(/\b\d+ \/ (\d+)\b[^<]*<[^>]*nActividades/)?.[1] ?? 1);
  }
  return [...found.values()];
}
