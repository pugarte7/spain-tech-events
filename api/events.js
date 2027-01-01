// GET /api/events?q=ia&lugar=madrid: thirty events of a search as a page of text,
// for an agent that can open links and nothing else (api/_open.js). The same
// search as find_events.
//
// It answers 200 even when it finds nothing: many chats show a page's text only then.
//
// With formato=json it gives the same search to the cards at /tarjetas/ (web/cards.js),
// twenty at a time, and with ids=… the events of a link that a chat made. With formato=html
// it is those cards in one file, which an agent saves (drawnFile in api/_drawn.js).
//
// With apuntar=ID,ID it says how to sign up for those events, as event_registration does,
// for an agent that has only the link. With preguntas=ID it says only what the form asks.
//
// A POST is one step on the cards of a chat, which goes on to PostHog (_steps.js).
//
// With calendario=ID it gives that event as a calendar file: a phone offers to
// save it, a computer downloads it.
import { analytics, countOpened, inUse, internalRequest, load, respond } from "./mcp.js";
import { agentOf } from "./_add.js";
import { opener } from "./_callers.js";
import { DRAWN_MAX, drawnFile } from "./_drawn.js";
import { codeIn, goingOn } from "./_installs.js";
import { eventsPage, eventsUrl, questionsPage, signupPage } from "./_open.js";
import { resolve } from "./_places.js";
import { batchUrl, cardsUrl, langOf, longDay, missedPlace, searchRead, unpriced, unreadDates } from "./_show.js";
import { cardStep } from "./_steps.js";
import { capture } from "./_track.js";
import { EVENT_ID, QueryError, clock, findEvents } from "./_discovery.js";
import { dayNamed } from "./_days.js";
import { TOPIC_NAMES, TYPE_NAMES, norm } from "./_events.js";
import { invite } from "../web/calendar.js";

export const LINK_CLIENT = "ste-link", CARDS_CLIENT = "ste-cards";
const PER_PAGE = 30, CARDS_PER_PAGE = 20, IDS_MAX = 50, SIGNUPS_MAX = 10;
const ONLINE = /^(online|on line|en linea|remoto|virtual)$/;
const YES = /^(si|yes|true|1)$/;
const OPEN = /^(open|abiert[ao]s?|si|yes|true|1)$/;
// The words people use for a type, besides the server's own.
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

// What the address asks for, in its own words, and the same as find_events takes it.
function searchIn(params) {
  const at = (...names) => given(params, names, 80), topic = norm(at("tema", "topic"));
  return { q: at("q", "query"), lugar: at("lugar", "region"), ciudad: at("ciudad", "city"), tipo: typeIn(at("tipo", "type")),
    tema: TOPIC_NAMES.includes(topic) ? topic : "", gratis: YES.test(norm(at("gratis", "free"))) ? "si" : "",
    desde: "", hasta: "", cfp: OPEN.test(norm(at("cfp", "ponencias"))) ? "open" : "", idioma: langOf(at("idioma", "language")) };
}
/** The days of the address go into `search`. The ones it could not tell come back in `unread`, `told` says that some came in words, and
 * `backwards` that there is no day between the two. */
function datesIn(params, search) {
  const unread = [], { today } = clock();
  let told = false;
  for (const [key, ...others] of [["desde", "from"], ["hasta", "to"]]) {
    const said = given(params, [key, ...others], 40), day = said && dayNamed(said, today);
    if (said && !day) unread.push(said);
    if (day && day !== said) told = true;
    search[key] = day || "";
  }
  return { unread, told, backwards: Boolean(search.hasta) && search.hasta < (search.desde || today) };
}
function argumentsOf(search) {
  const place = norm(search.lugar), everywhere = resolve(search.lugar, { field: "region", exact: true }).place?.kind === "country";
  return { ...(search.q && { query: search.q }), ...(search.tema && { topic: search.tema }),
    ...(ONLINE.test(place) ? { online: "true" } : place && !everywhere ? { region: search.lugar } : {}),
    ...(search.ciudad && { city: search.ciudad }),
    ...(search.cfp && { cfp: search.cfp }), ...(search.tipo && { type: search.tipo }), ...(search.gratis && { free: "true" }),
    ...(search.desde && { from: search.desde }), ...(search.hasta && { to: search.hasta }) };
}
const between = ({ desde, hasta }) => (desde && hasta ? (desde === hasta ? `El ${longDay(desde)}.` : `Del ${longDay(desde)} al ${longDay(hasta)}.`)
  : desde ? `Desde el ${longDay(desde)}.` : hasta ? `Hasta el ${longDay(hasta)}.` : "");
const BACKWARDS = ({ desde, hasta }) => (desde ? `La última fecha, el ${longDay(hasta)}, es anterior a la primera, el ${longDay(desde)}.` : `El ${longDay(hasta)} ya ha pasado.`);
const NOT_A_PLACE = { ambiguous: "Hay varios sitios con ese nombre.", unknown: "No hay ningún sitio con ese nombre.", abroad: "Solo hay eventos en España." };
const call = (client, args, name = "find_events", id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args,
  _meta: { "io.modelcontextprotocol/clientInfo": { name: client, version: "1" } } } });

// A chat's link names its events, so a newer index never changes which ones it shows.
function byId(index, ids) {
  const wanted = [...new Set(ids.split(","))].filter((id) => EVENT_ID.test(id)).slice(0, IDS_MAX);
  const events = wanted.flatMap((id) => findEvents(index, { id }).events);
  return { events, total: events.length, gone: wanted.length - events.length, generated_at: index.generated_at };
}

// The events and what each form asks. One request reads a few live forms (respond), and the rest say where theirs is.
async function signups(index, ids) {
  const { events, gone } = byId(index, ids);
  const shown = events.slice(0, SIGNUPS_MAX);
  const msg = shown.map((e, i) => call(LINK_CLIENT, { id: e.id }, "event_registration", i + 1));
  const body = shown.length ? await respond(index, msg) : [];
  return { msg, body, gone, forms: shown.map((event, i) => {
    const { isError, structuredContent } = body[i]?.result ?? {};
    return { event, form: isError ? null : structuredContent };
  }) };
}

function calendar(index, id) {
  const [found] = EVENT_ID.test(id) ? findEvents(index, { id }).events : [];
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  if (!found) return new Response("Este evento ya no está en la lista.\n", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  if (found.date_precision) return new Response("Este evento todavía no tiene día.\n", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(invite(found), { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `inline; filename="evento-${id}.ics"` } });
}

export default {
  async fetch(request) {
    if (!["GET", "HEAD", "POST"].includes(request.method))
      return new Response("GET only\n", { status: 405, headers: { Allow: "GET, HEAD, POST", "Cache-Control": "no-store" } });
    const url = new URL(request.url), started = Date.now(), search = searchIn(url.searchParams), dates = datesIn(url.searchParams, search);
    const salto = url.searchParams.get("salto") ?? "", offset = /^\d{1,4}$/.test(salto) ? Number(salto) : 0;
    // The code of the link this agent came with goes on in the addresses of the page.
    const link = codeIn(url.searchParams), code = goingOn(link);
    search.c = code;
    const privateVisit = url.searchParams.get("dnt") === "1" || request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1";
    if (request.method === "POST") {
      const step = cardStep(await request.text(), internalRequest(Object.fromEntries(request.headers)));
      if (step && !privateVisit) await capture([step]);
      return new Response(step ? null : "This address is for GET. A POST takes one step of the cards and nothing else.\n",
        { status: step ? 204 : 400, headers: { "Cache-Control": "no-store" } });
    }
    const count = async (msg, body, who) => {
      if (privateVisit) return;
      const headers = Object.fromEntries(request.headers);
      try { await capture([...analytics(headers, msg, body, started, null, who), ...(who?.ste_via ? inUse(link, headers) : [])]); } catch (e) { console.error(e); }
    };
    // Who is behind a page of text, never behind the cards, which a person opens (_callers.js).
    const agent = () => opener(Object.fromEntries(request.headers), { link });
    // `private`, as the page: CloudFront's key leaves the query out.
    const cards = (answer, status = 200) => Response.json(answer, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
    const forCards = url.searchParams.get("formato") === "json", asFile = url.searchParams.get("formato") === "html", dated = url.searchParams.get("calendario"),
      picked = url.searchParams.get("apuntar"), asks = url.searchParams.get("preguntas");
    try {
      const index = await load(url);
      if (dated !== null) {
        const file = calendar(index, dated);
        if (!privateVisit && file.ok && request.method === "GET") await countOpened("calendar_added", request, { event_id: dated });
        return file;
      }
      if (forCards) {
        const ids = url.searchParams.get("ids");
        if (ids) return cards({ structuredContent: byId(index, ids.slice(0, 11 * IDS_MAX)), asked: {} });
        const asked = argumentsOf(search);
        const msg = call(CARDS_CLIENT, { ...asked, limit: String(CARDS_PER_PAGE), ...(offset && { offset: String(offset) }) });
        const body = await respond(index, msg, { cards: true });
        await count(msg, body);
        return cards({ isError: body.result?.isError, structuredContent: { ...body.result?.structuredContent, ...(dates.backwards && { reason: "dates" }),
          ...(dates.unread.length && { unread_dates: dates.unread }) }, asked });
      }
      if (asFile) {
        // Not counted: the agent made this search a moment ago and read this address in its answer.
        const ids = url.searchParams.get("ids")?.slice(0, 11 * IDS_MAX);
        let found;
        try { found = ids ? null : findEvents(index, { ...argumentsOf(search), view: "summary", limit: String(DRAWN_MAX) }); } catch (e) { if (!(e instanceof QueryError)) throw e; }
        const near = found && !found.total ? found.no_match?.suggestions ?? [] : null;
        const { events } = byId(index, ids ?? (near ?? found?.events ?? []).map((e) => e.id).join(","));
        for (const e of events) e.series = found?.events.find((x) => x.id === e.id)?.series;
        // With none, the page below says why and which places to try.
        if (ids || events.length) return new Response(drawnFile(events, { total: found?.total || events.length, url: ids ? batchUrl(url.origin, events, search.idioma) : cardsUrl(url.origin, search),
          near: !!near, missed: missedPlace(found), read: searchRead(found?.understood), quiet: found?.price_not_published, unread: dates.unread.join(", "), cfp: search.cfp, lang: search.idioma }), {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:" } });
      }
      if (asks !== null) {
        // Not counted: event_registration gave this address a moment ago.
        const { gone, forms } = await signups(index, asks.slice(0, 11 * IDS_MAX));
        return questionsPage(url.origin, forms, { gone });
      }
      if (picked !== null) {
        const { msg, body, gone, forms } = await signups(index, picked.slice(0, 11 * IDS_MAX));
        const reply = signupPage(url.origin, forms, { gone, code, note: forms.length || gone ? "" : "Falta el id de un evento. Está en la dirección de «Apuntarse» de cada evento de una búsqueda." });
        if (msg.length) await count(msg, body, agent());
        return reply;
      }
      const asked = argumentsOf(search);
      const msg = call(LINK_CLIENT, { ...asked, limit: String(PER_PAGE), ...(offset && { offset: String(offset) }) });
      const body = await respond(index, msg);
      const found = body.result?.isError ? null : body.result?.structuredContent;
      const { suggestions: near = [], nearest = [] } = found?.no_match ?? {}, missed = missedPlace(found), understood = found?.understood ?? [], read = searchRead(understood);
      const { reason, places = [] } = body.result?.structuredContent ?? {}; // of a place nobody knows
      const said = found ? found.total ? read && `Resultados de ${read}.` : missed ? `No hay ninguno en ${missed}. Estos son los más cercanos.`
        : near.length ? "No hay ningún evento que cumpla todo. Estos son los más parecidos." : "No hay eventos con esa búsqueda."
        : dates.backwards ? BACKWARDS(search) : NOT_A_PLACE[reason] ?? "Esta búsqueda no es válida. En q vale un tema o una tecnología, y en lugar una ciudad o una comunidad autónoma de España.";
      const note = [unreadDates(dates.unread), dates.told && found && between(search), said, unpriced(found)].filter(Boolean).join(" ");
      const elsewhere = near.length ? [] : found ? nearest.map((t) => [`${t.city}, a ${t.distance_km} km`, t.city]) : places.map((name) => [name, name]);
      const events = found?.events?.length ? found.events : near;
      // One question for everybody, under events that are what they asked for (api/_add.js).
      const who = agentOf(request.headers.get("user-agent")), asksToAdd = found?.total && !offset && who !== "none" ? who : undefined;
      const reply = eventsPage(url.origin, search, { place: searchRead(understood.filter((u) => u.field !== "query")), elsewhere: elsewhere.map(([name, lugar]) => [name, { ...search, ...(!asked.region && !asked.city && { q: "" }), ciudad: "", lugar }]),
        events, total: found?.total || near.length, first: offset + 1, note, asOf: asDay(found?.generated_at), cards: cardsUrl(url.origin, search), agent: asksToAdd,
        next: found?.next_offset && eventsUrl(url.origin, { ...search, salto: String(found.next_offset) }) });
      await count(msg, body, agent());
      return reply;
    } catch (e) {
      console.error(e);
      if (forCards) return cards({ isError: true }, 503);
      return eventsPage(url.origin, search, { note: "Ahora no se pueden leer los eventos. Suele arreglarse en unos minutos." });
    }
  },
};
