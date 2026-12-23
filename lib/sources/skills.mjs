// Public digital-skills centres with a dated timetable: Barcelona, the Basque
// Country and Palma. They also teach spreadsheets and Instagram, so only
// courses whose title names a technical subject come in.
import { dayOf, norm, regionOf } from "../classify.mjs";
import { textOf } from "../html.mjs";
import { enrich, pages } from "../pages.mjs";
import { polite } from "../polite.mjs";
import { municipality } from "../../api/_municipalities.js";

const SUBJECT = new RegExp("^go(?=:| per)|\\b(?:" + [
  "ia", "ai", "intel.?ligencia artificial", "inteligencia artificial", "chatgpt", "codex", "claude", "copilot", "gemini", "prompts?",
  "chatbots?", "xatbots?", "agent[es]?s (?:de ia|d'ia|autonoms)", "vibe coding", "machine learning", "n8n", "power automate", "automatizacion digital",
  "python", "java", "javascript", "php", "sql", "mysql", "postgresql", "html", "css", "git", "github", "app inventor", "logica de la programacio",
  "docker", "kubernetes", "aws", "azure", "linux", "cisco", "wireshark", "cibersegur\\w+", "scrum",
  "wordpress", "woocommerce", "shopify", "figma", "(?:pagines|paginas) web", "power bi", "looker studio", "big data", "bases? de dades",
  "unity", "blender", "qgis", "impresion 3d", "internet de las cosas", "realidad virtual", "robotica", "arduino",
].join("|") + ")\\b");
const EVERYDAY = new RegExp("\\b(?:" + [
  "excel", "word", "power ?point", "onedrive", "onenote", "office", "ofimatica", "365", "access", "canva", "photoshop", "illustrator", "adobe",
  "instagram", "facebook", "tiktok", "linkedin", "youtube", "rrss", "(?:redes sociales|xarxes socials)", "social media", "seo", "aiseo", "geo",
  "ads", "publici\\w+", "mar(?:k|qu)eting", "branding", "copywriting", "storytelling", "podcasts?", "embut", "crm", "presentacion\\w*", "traductor",
].join("|") + ")\\b");
export function technical(title) {
  const words = norm(title).replace(/l·l/g, "ll");
  return SUBJECT.test(words) && !EVERYDAY.test(words);
}
// The index reads topics in Spanish and English.
export const spanish = (title) => /intel.ligència artificial/i.test(title) ? { keywords:"inteligencia artificial" } : {};

// --- Cibernàrium, Barcelona Activa ---------------------------------------------------

const CIBER = "https://cibernarium.barcelonactiva.cat/";
const PORTLET = "_cAct_INSTANCE_uhcx_";
// The site's own page size. Larger pages sometimes come back empty.
const SIZE = 15;
const listing = (start) => `${CIBER}ca/web/guest/formacions?p_p_id=cAct_INSTANCE_uhcx&p_p_lifecycle=2&p_p_state=normal`
  + `&p_p_mode=view&p_p_cacheability=cacheLevelPage&${PORTLET}start=${start}&${PORTLET}end=${start + SIZE}&${PORTLET}typeView=1`;

const MONTH = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "Mon Feb 01 16:00:00 CET 2027", already on Barcelona's clock. */
const clock = (value) => {
  const [, month, day, time, year] = String(value ?? "").match(/^\w{3} (\w{3}) (\d\d) (\d\d:\d\d:\d\d) \w+ (\d{4})$/) ?? [];
  const m = MONTH.indexOf(month) + 1;
  return m ? `${year}-${String(m).padStart(2, "0")}-${day}T${time}` : null;
};
const STATUS = { DISP0:"open", DISP2:"closed", DISP3:"full", DISP4:"closed", DISP52:"not_open_yet" };

export function cibernariumPage(data, today) {
  if (!Array.isArray(data?.activities) || !Number.isInteger(data.numActivities)) throw new Error("Missing Cibernàrium calendar");
  return data.activities.flatMap((course) => {
    if (course.category !== "Formació tecnològica especialitzada" || !technical(course.title)) return [];
    // Self-paced courses have an opening date but no sessions.
    return (course.listEditions ?? []).filter((edition) => edition.listSessions?.length).flatMap((edition) => {
      const sessions = edition.listSessions, first = sessions[0];
      const start = clock(first.beginDateTime), end = clock(sessions.at(-1).endDateTime);
      if (!start || start.slice(0, 10) < today) return [];
      const remote = sessions.every((s) => s.centerType === "Zoom");
      const place = sessions.find((s) => s.centerType === "Sessió presencial");
      if (!remote && !place) return [];
      const spots = edition.registrationCode === "DISP0" ? Number(edition.registrationDesc?.match(/Places disponibles: (\d+)/)?.[1]) : NaN;
      return [{ source:"cibernarium", source_id:`${course.activityId}:${start}`, title:textOf(course.title), start, end,
        url:`${CIBER}formacio?activityId=${course.activityId}`, online:remote,
        ...(remote ? { region_hint:"CT" } : { city:/^barcelona$/i.test(place.centerTown) ? "Barcelona" : null, region_hint:"CT",
          venue:textOf(place.centerName).replace(/^AC_/, "") || null, address:textOf(place.centerAddress) || null }),
        organizer:"Cibernàrium · Barcelona Activa", ...spanish(course.title), description:textOf(course.description), registration:STATUS[edition.registrationCode] ?? null,
        ...(Number.isFinite(spots) && { spots_left:spots }), fallback_type:"workshop", trusted:true }];
    });
  });
}

export const cibernarium = {
  crawl: (http, now = new Date()) => pages("Cibernàrium", async (page) => {
    const data = await polite(http).json(listing((page - 1) * SIZE));
    const events = cibernariumPage(data, dayOf(now.toISOString()));
    const left = data.numActivities - page * SIZE;
    if (!data.activities.length && left > -SIZE) throw new Error("empty page before the end");
    return { events, more:left > 0 };
  }, 40),
};

// --- SPRI, Basque Government ---------------------------------------------------------

const SPRI = "https://www.spri.eus/es/agenda/";
export function spriPage(html) {
  const cards = html.split('<div class="box-agenda').slice(1);
  if (!html.includes("archive-event-v3") && !cards.length) throw new Error("Missing SPRI calendar");
  const events = cards.flatMap((card) => {
    const title = textOf(card.match(/<h3>([\s\S]*?)<\/h3>/)?.[1]);
    const [, format, day, month, year, time] = textOf(card.match(/class="description">([\s\S]*?)<\/span>/)?.[1])
      .match(/^(.*?) (\d\d)\.(\d\d)\.(20\d\d) \/ (\d\d:\d\d)$/) ?? [];
    const url = card.match(/href="(https:\/\/www\.spri\.eus\/es\/agenda\/[\w%-]+\/)"/)?.[1];
    const online = /^webinar$/i.test(format);
    if (!year || !url || !technical(title) || !(online || /^evento presencial$/i.test(format))) return [];
    const start = `${year}-${month}-${day}T${time}`;
    return [{ source:"spri", source_id:`${url}:${start}`, title, url, start, online, region_hint:"PV",
      organizer:"SPRI · Gobierno Vasco", fallback_type:online ? "talk" : "workshop", trusted:true }];
  });
  return { events, more:cards.length > 0 };
}

/** Only the page of an in-person session says where it is. */
export function spriPlace(html) {
  const [, venue, postcode, town] = textOf(html.replace(/<\/(?:p|div|li|span|h\d)>|<br\s*\/?>/gi, " | "))
    .match(/Evento presencial(?: \|)+ ([^|]{4,90}?)(?: \|)+ [^|]*?\b((?:01|20|48)\d{3}),? ([^|,(]+)/) ?? [];
  return town ? { venue:venue.trim(), city:town.trim(), postcode } : null;
}

export const spri = {
  crawl: async (http) => {
    const ask = polite(http);
    const result = await pages("SPRI", async (page) => spriPage(await ask.text(page === 1 ? SPRI : `${SPRI}page/${page}/`)), 15);
    const placed = (result.records ?? result).filter((event) => !event.online);
    const { warning } = await enrich(placed, async (event) => {
      const place = spriPlace(await ask.text(event.url));
      if (place) Object.assign(event, { city:place.city, venue:place.venue });
    });
    const problem = [result.warning, warning].filter(Boolean).join("; ");
    return problem ? { records:result.records ?? result, warning:problem } : result;
  },
};

// --- KZgunea, the Basque network of public computer rooms ----------------------------

const KZ = "https://www.kzgunea.eus/es/proximos-cursos";
const KZ_PORTLET = "_kzguneaproximoscursos_WAR_z01pportlet_";
const timetable = (ids, page) => `${KZ}?p_p_id=kzguneaproximoscursos_WAR_z01pportlet&p_p_lifecycle=0&${KZ_PORTLET}view=advancedSearch`
  + `&${KZ_PORTLET}idTipoOrden=-1&${KZ_PORTLET}idCurso=${encodeURIComponent(`[${ids}]`)}&${KZ_PORTLET}pagina=${page}`;

/** The ids of its technical courses, from the search box. */
export function kzguneaCourses(html) {
  const boxes = [...html.matchAll(/<select[^>]*name="idCurso"[\s\S]*?<\/select>/g)].map(([box]) => box);
  const options = boxes.flatMap((box) => [...box.matchAll(/<option[^>]*value="(\d+)"[^>]*>([\s\S]*?)<\/option>/g)]);
  if (!options.length) throw new Error("Missing KZgunea course list");
  return [...new Set(options.filter(([, , name]) => technical(textOf(name))).map(([, id]) => id))];
}

const TOWN = { "Donostia-San Sebastián":"San Sebastián", "Vitoria-Gasteiz":"Vitoria" };
export function kzguneaPage(html, today) {
  const cards = html.split(/<div class="[^"]*\bplanificacion"/).slice(1);
  if (!cards.length && !/planificaciones-listado/.test(html)) throw new Error("Missing KZgunea timetable");
  const events = cards.flatMap((card) => {
    const [, id, name] = card.match(/\/cursos\/-\/1\/detalle\/(\d+)"[^>]*>([\s\S]*?)<\/a>/) ?? [];
    const [first, last] = [...(card.match(/class="fechas">([\s\S]*?)<\/p>/)?.[1] ?? "").matchAll(/(\d\d)\/(\d\d)\/(20\d\d)/g)]
      .map(([, d, m, y]) => `${y}-${m}-${d}`);
    const [from, to] = textOf(card.match(/class="horas">([\s\S]*?)<\/p>/)?.[1]).match(/\d\d:\d\d/g) ?? [];
    if (!id || !first || !from || first < today) return [];
    const labels = [...(card.match(/class="etiquetas">([\s\S]*?)<div class="detalles"/)?.[1] ?? "").matchAll(/<\/i>([^<]+)/g)].map(([, l]) => l.trim());
    const [centreId, centre] = (card.match(/\/centros\/-\/3\/detalle\/(\d+)"[^>]*>([\s\S]*?)<\/a>/) ?? []).slice(1).map(textOf);
    const online = !centre && labels.some((l) => /^(?:videoconferencia|charla en directo)$/i.test(l));
    // A distance course has no timetable to attend.
    if (!centre && !online) return [];
    const town = centre?.split(":")[0].trim();
    const known = town && (regionOf(TOWN[town] ?? town) ? { name:TOWN[town] ?? town } : municipality(town, "PV"));
    return [{ source:"kzgunea", source_id:`${id}:${centreId ?? labels.join()}:${first}T${from}`,
      // A page per centre: linked to the course, two towns at the same hour would read as one session.
      url:`${KZ}/-/2/${centreId ? `centro/${centreId}` : `curso/${id}`}`, title:textOf(name) + (labels.includes("Euskera") ? " (en euskera)" : ""),
      start:`${first}T${from}`, end:`${last ?? first}T${to ?? from}`, online, region_hint:"PV",
      ...(centre && { city:known?.name ?? town, venue:`KZgunea ${centre}` }), organizer:"KZgunea · Gobierno Vasco",
      registration:/Aún quedan plazas/i.test(card) ? "open" : null, fallback_type:"workshop", trusted:true }];
  });
  const [, shown, total] = textOf(html).match(/intervalo \d+ - (\d+) de (\d+) resultados/) ?? [];
  return { events, more:Number(shown) < Number(total) };
}

export const kzgunea = {
  crawl: async (http, now = new Date()) => {
    const ask = polite(http), today = dayOf(now.toISOString());
    const ids = kzguneaCourses(await ask.text(KZ));
    if (!ids.length) return [];
    return pages("KZgunea", async (page) => kzguneaPage(await ask.text(timetable(ids, page)), today), 15);
  },
};

// --- PalmaActiva ---------------------------------------------------------------------

const PALMA = "https://palmaactiva.empleactiva.com";
export function palmaPage(html, today) {
  const cards = html.split("tarjeta-curso").slice(1);
  if (!cards.length && !/datos-curso|cphPagina/.test(html)) throw new Error("Missing PalmaActiva calendar");
  return cards.flatMap((card) => {
    const [, path, name] = card.match(/class="nombre" href="(\/curso\/[\w%-]+)">([\s\S]*?)<\/a>/) ?? [];
    const [start, end] = [...(card.match(/class="inicio-fin">([\s\S]*?)<\/span>/)?.[1] ?? "").matchAll(/(\d\d)\/(\d\d)\/(20\d\d)/g)]
      .map(([, d, m, y]) => `${y}-${m}-${d}`);
    const facts = textOf(card.match(/class="caracteristicas">([\s\S]*?)<\/span>\s*<\/?(?:div|a|span)/)?.[1] ?? card);
    const title = textOf(name);
    if (!path || !start || start < today || !technical(title) || !/Localitat ?: PALMA/i.test(facts) || /Àrea ?: Informàtica bàsica/i.test(facts)) return [];
    return [{ source:"palmaactiva", source_id:`${path}:${start}`, url:PALMA + path, title, start, end, city:"Palma", region_hint:"IB",
      organizer:"PalmaActiva · Ajuntament de Palma", capacity:Number(facts.match(/Places ?: (\d+)/)?.[1]) || null,
      ...(/Preu ?: Grat/i.test(facts) && { free:true }), fallback_type:"workshop", trusted:true }];
  });
}
export const palma = {
  crawl: async (http, now = new Date()) => palmaPage(await polite(http).text(`${PALMA}/formacion/`), dayOf(now.toISOString())),
};
