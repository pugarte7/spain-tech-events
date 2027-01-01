// Sarao (saraoia.com): a hand-reviewed agenda of in-person AI meetups in
// Spain, published as open data (CC BY 4.0, cite Sarao and link its page of
// the event first). `url` is that page; `register_url` is where to sign up.
import { createHash } from "node:crypto";
import { pilot, saraoLink } from "../../api/_sarao.js";
import { cityIn, norm, priceIn } from "../classify.mjs";
import { municipalitiesNamed, municipality } from "../../api/_municipalities.js";
const FEED = "https://saraoia.com/eventos.json";
// Called off on the organiser's page while the agenda still lists it.
const CANCELLED = new Set(["https://www.meetup.com/the-vcc/events/316677517"]);
export const keepsEvent = (event) => !CANCELLED.has(event.register_url);
// The hour on the tickets, when the agenda has another one.
const STARTS = new Map([["https://saraoia.com/evento/2027-01-29-ggj27-game-jam-bcn-upc-27", "2027-01-29T16:00:00+01:00"]]);

// `ciudad` is the agenda that lists the event, often the provincial capital. `barrio` is its
// district, or its town when that is another one of the province: Vigo under Pontevedra. The
// province tells Salamanca, a district of Madrid, from the city. Without it, the town can be in the
// place or the title ("Madrid" for a campus in Fuenlabrada), but never from a street name
// ("C. de Toledo", "C. de Alcalá").
const STREET = /(^|[\s,(])(c\.|c\/|calle|carrer|cam\.|camino|cam[ií]|avda?\.?|avenida|avinguda|av\.|paseo|passeig|p\.º|plaza|pla[cç]a|r[uú]a|ctra\.?|carretera)\s[^,(]*/giu;
export function townOf({ ciudad, barrio, lugar, titulo }) {
  const home = ciudad && municipality(ciudad);
  if (!home) return ciudad ?? null;
  if (municipalitiesNamed(barrio).some((town) => town.province === home.province)) return barrio;
  for (const text of [(lugar ?? "").replace(STREET, "$1"), titulo ?? ""]) {
    const town = cityIn(text), found = town && municipality(town);
    if (found?.province === home.province && norm(found.name) !== norm(home.name)) return found.name;
  }
  return ciudad;
}

export function parse(feed) {
  return (feed.eventos ?? []).filter((e) => e.ficha && e.inicio).map((e) => {
    const tags = e.etiquetas ?? [], has = (tag) => tags.includes(tag);
    const [price_min, currency] = priceIn(e.precio) ?? [null, null];
    return {
      source: "sarao", source_id: e.ficha, title: e.titulo, url: e.ficha, register_url: e.inscripcion ?? null,
      start: STARTS.get(e.ficha) ?? e.inicio, end: e.fin ?? null, city: townOf(e), venue: e.lugar ?? null, address: e.lugar ?? null, online: false,
      organizer: e.organiza ?? null, description: e.descripcion ?? null, keywords: `IA ${tags.join(" ")}`,
      free: e.precio === "Gratis" ? true : price_min !== null ? false : null, price_min, currency,
      registration: has("lista de espera") ? "waitlist" : has("agotado") ? "full" : null,
      approval: has("con aprobación") || has("con selección") ? true : null,
      fallback_type: has("hackathon") ? "hackathon" : has("taller práctico") ? "workshop" : "meetup", trusted: true,
    };
  });
}
/** The feed is the whole agenda: what it no longer lists has been withdrawn. */
export const complete = true;

// The descriptions sometimes qualify an hour, last day or waitlist. Check them
// for changes along with the licence, without putting their text on a page.
export function fingerprint(feed, { ficha, ficha_en, titulo, inicio, fin, lugar, ciudad, barrio, precio, etiquetas, descripcion }) {
  return createHash("sha256").update(JSON.stringify([feed.web, feed.cita, feed.condiciones, ficha, ficha_en,
    titulo, inicio, fin, lugar, ciudad, barrio, precio, etiquetas, descripcion])).digest("hex").slice(0, 32);
}

export async function crawl(http) {
  const feed = await http.json(FEED);
  const records = parse(feed);
  const pageIds = Object.entries(pilot).filter(([, page]) => {
    const matches = feed.eventos.filter(e => e.ficha === saraoLink(page.slug));
    return matches.length === 1 && fingerprint(feed, matches[0]) === page.fingerprint;
  }).map(([id]) => id);
  return { records, pageIds };
}
