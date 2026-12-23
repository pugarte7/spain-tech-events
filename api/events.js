// GET /api/events?q=ia&lugar=madrid: eight events of a search as a page of text,
// for an agent that can open links and nothing else (api/_open.js). The same
// search as find_events.
//
// It answers 200 even when it finds nothing: many chats show a page's text only then.
import { analytics, load, respond } from "./mcp.js";
import { eventsPage, eventsUrl } from "./_open.js";
import { capture } from "./_track.js";
import { norm, TYPE_NAMES } from "./_events.js";

export const LINK_CLIENT = "ste-link";
const PER_PAGE = 8;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ONLINE = /^(online|on line|en linea|remoto|virtual)$/, SPAIN = /^(espana|spain|toda espana)$/;
const YES = /^(si|yes|true|1)$/;
// The words people use for a type, besides the server's own.
const COURSE = /^(cursos?|formacion(es)?|training|courses?)$/;
const TYPES = { conferencia: "conference", congreso: "conference", taller: "workshop", charla: "talk", competicion: "competition", hackaton: "hackathon" };

const given = (params, names, most) => {
  const value = names.map((n) => params.get(n)).find((v) => v?.trim());
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, most);
};
const typeIn = (text) => {
  const word = norm(text), one = word.replace(/s$/, "");
  return [word, one, TYPES[word], TYPES[one], TYPES[word.replace(/es$/, "")]].find((t) => TYPE_NAMES.includes(t)) ?? "";
};
const asDay = (iso) => (Number.isNaN(Date.parse(iso)) ? null
  : new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" }).format(new Date(iso)));

export default {
  async fetch(request) {
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("GET only\n", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
    const url = new URL(request.url), started = Date.now(), at = (...names) => given(url.searchParams, names, 80);
    const kind = at("tipo", "type");
    const search = { q: at("q", "query"), lugar: at("lugar", "city", "region"), tipo: COURSE.test(norm(kind)) ? "curso" : typeIn(kind),
      gratis: YES.test(norm(at("gratis", "free"))) ? "si" : "",
      desde: ISO_DAY.test(at("desde", "from")) ? at("desde", "from") : "", hasta: ISO_DAY.test(at("hasta", "to")) ? at("hasta", "to") : "" };
    const offset = /^\d{1,4}$/.test(at("salto")) ? Number(at("salto")) : 0;
    const place = norm(search.lugar);
    try {
      const index = await load(url);
      const msg = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: {
        series: "next", limit: String(PER_PAGE), ...(offset && { offset: String(offset) }), ...(search.q && { query: search.q }),
        ...(ONLINE.test(place) ? { online: "true" } : place && !SPAIN.test(place) ? { region: search.lugar } : {}),
        ...(search.tipo === "curso" ? { training: "true" } : search.tipo && { type: search.tipo }), ...(search.gratis && { free: "true" }),
        ...(search.desde && { from: search.desde }), ...(search.hasta && { to: search.hasta }) },
      _meta: { "io.modelcontextprotocol/clientInfo": { name: LINK_CLIENT, version: "1" } } } };
      const body = await respond(index, msg);
      const found = body.result?.isError ? null : body.result?.structuredContent;
      const near = found?.no_match?.suggestions ?? [];
      const note = !found ? "Esta búsqueda no es válida. En q vale un tema o una tecnología, y en lugar una ciudad o una comunidad autónoma de España."
        : found.total ? null : near.length ? "No hay ningún evento que cumpla todo. Estos son los más parecidos." : "No hay eventos con esa búsqueda.";
      const events = found?.events?.length ? found.events : near;
      const courses = !search.tipo && found?.training && { ...found.training, url: eventsUrl(url.origin, { ...search, tipo: "curso" }) };
      const reply = eventsPage(url.origin, search, { events, courses, total: found?.total || near.length, first: offset + 1, note, asOf: asDay(found?.generated_at),
        next: found?.next_offset && eventsUrl(url.origin, { ...search, salto: String(found.next_offset) }) });
      try { await capture(analytics(Object.fromEntries(request.headers), msg, body, started)); } catch (e) { console.error(e); }
      return reply;
    } catch (e) {
      console.error(e);
      return eventsPage(url.origin, search, { note: "Ahora no se pueden leer los eventos. Suele arreglarse en unos minutos." });
    }
  },
};
