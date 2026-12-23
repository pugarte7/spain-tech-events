// Gancio, the free agenda that hacklabs and social centres run themselves.
// Every instance has the same API. They list all kinds of events, so only
// those whose title or tags are about technology are kept.
import { cityIn } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { polite } from "../polite.mjs";

// Host and the city it covers. hacker.convoca.la gathers hacklabs of several
// countries: there the address has to name a Spanish town.
const HOSTS = {
  "hacker.convoca.la": null, "mad.convoca.la": "Madrid", "bcn.convoca.la": "Barcelona", "mlg.convoca.la": "Málaga",
  "burgos.convoca.la": "Burgos", "castello.convoca.la": "Castellón", "mallorca.convoca.la": "Palma", "eventosmurcia.org": "Murcia",
  "agenda.henares.org": "Alcalá de Henares",
};
const TITLE = /hack(?!ney)|tecnol[oò]g|inform[aàá]tic|\b(?:software|hardware|linux|gnu|arduino|privacidad digital|ciberseguridad|cibers[eé]guret|criptopart(?:y|ie)|fediverso|inteligencia artificial|intel·lig[eè]ncia artificial|IA)\b/i;
const TAG = /^(?:hack(?:lab|meeting|at[oh]+n|ing|tivism[eo]?)|(?:software|programari|hardware) ?(?:libre|lliure)|linux|gnu|tecnolog[ií]a|sobiran[ií]a tecnol[oò]gica|soberan[ií]a tecnol[oó]gica|inform[aàá]tica|ciberseguridad|programaci[oó]n?|makers?)$/i;

export function parse(payload, host) {
  if (!Array.isArray(payload)) throw new Error("Missing Gancio calendar");
  return payload.flatMap((event) => {
    const tags = (event.tags ?? []).map((tag) => String(tag?.tag ?? tag)), address = event.place?.address ?? "";
    const tech = TITLE.test(event.title) || tags.filter((tag) => TAG.test(tag)).length >= 2;
    const city = cityIn(address) ?? HOSTS[host];
    if (!event.slug || !event.start_datetime || !tech || !city || tags.includes("italia")) return [];
    return [{
      source: "gancio", source_id: `${host}:${event.id}`, title: event.title, url: `https://${host}/event/${event.slug}`,
      start: new Date(event.start_datetime * 1000).toISOString(), end: event.end_datetime ? new Date(event.end_datetime * 1000).toISOString() : null,
      timezone: "Europe/Madrid", city, venue: event.place?.name ?? null, address: address || null, online: false,
      organizer: event.place?.name ?? null, description: null, keywords: tags.join(" "), free: null, registration: null,
      fallback_type: /congr[eé]s/i.test(event.title) ? "conference" : "meetup", trusted: true,
    }];
  });
}

export async function crawl(http, now = new Date()) {
  const web = polite(http), start = Math.floor(now.getTime() / 1000);
  return collect("gancio", Object.keys(HOSTS), async (host, add) =>
    add(parse(await web.json(`https://${host}/api/events?start=${start}&max=500`), host)), { separateHosts: true });
}
