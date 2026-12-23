// Student contests and informatics gatherings that announce each edition on
// a page of their own, mostly in cities no meetup platform reaches.
import { cityIn, dayOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { polite } from "../polite.mjs";
import { nextEdition } from "./confsites.mjs";

const DAY = String.raw`\d{1,2}(?: ?(?:a|y|al|-|–) ?\d{1,2})? (?:de )?\p{L}+ (?:de )?20\d\d`;
const olympiad = { fallback_type:"competition", registration:"restricted", keywords:"olimpiada programación algoritmos estudiantes" };

// [page, words that prove it is still the same site, events]. Each event has
// the sentence its date is in, so a deadline is never taken for the event.
export const PAGES = [
  ["https://www.eurobot.es/", /Eurobot Spain/, [
    { title:"Eurobot Spain Senior y Eurobot Comunidad de Madrid", when:`Eurobot Spain Senior y Eurobot Comunidad de Madrid (${DAY})` },
    { title:"Eurobot Spain Junior y Profes", when:`Eurobot Spain Junior y Profes (${DAY})` },
  ], { fallback_type:"competition", city:"Alcalá de Henares", region_hint:"MD", venue:"Escuela Politécnica Superior, Universidad de Alcalá",
    where:/Escuela Politécnica Superior Universidad de Alcalá/, organizer:"Universidad de Alcalá", keywords:"robótica programación estudiantes",
    description:"Competición de robótica por equipos en la Universidad de Alcalá. Reglas, categorías e inscripción en la web de Eurobot Spain." }],
  ["https://astichallenge.com/", /ASTI/, [{ title:"ASTI Robotics Challenge · Gran final", when:`(${DAY}) GRAN FINAL en Burgos` }],
    { fallback_type:"competition", city:"Burgos", region_hint:"CL", organizer:"ASTI Foundation", keywords:"robótica programación estudiantes",
      description:"Final del desafío de robótica para equipos de Bachillerato, Formación Profesional y Universidad." }],
  ["https://ciberseg.web.uah.es/", /Jornadas de Seguridad y Ciberdefensa/i, [
    { title:"CIBERSEG · Jornadas de Seguridad y Ciberdefensa de la Universidad de Alcalá", when:`(${DAY}) [XVLI]+ Jornadas de Seguridad y Ciberdefensa` },
  ], { fallback_type:"conference", city:"Alcalá de Henares", region_hint:"MD", venue:"Escuela Politécnica Superior, Universidad de Alcalá",
    where:/Salón de Actos de la Escuela Politécnica Superior de la Universidad de Alcalá/, organizer:"Universidad de Alcalá", keywords:"ciberseguridad ciberdefensa",
    description:"Charlas y talleres de ciberseguridad y ciberdefensa en la Escuela Politécnica Superior de la Universidad de Alcalá." }],
  ["https://etsiit.ugr.es/la-escuela/actividades/olimpiadainformatica", /Olimpiada Informática de Granada/, [
    { title:"Olimpiada Informática · Granada", when:`Fecha: (?:\\p{L}+, )?(${DAY})` },
  ], { ...olympiad, city:"Granada", region_hint:"AN", venue:"ETSIIT, Universidad de Granada", organizer:"Universidad de Granada",
    description:"Fase regional de la Olimpiada Informática Española para estudiantes de Secundaria, Bachillerato y Formación Profesional." }],
  // One post per edition: next season's address has to be added by hand.
  ["https://esingenieria.uca.es/noticia/iv-edicion-de-la-olimpiada-informatica-de-cadiz-2027/", /Olimpiada Informática de Cádiz/, [
    { title:"Olimpiada Informática · Cádiz", when:`fase local/regional tendrá lugar el (?:\\p{L}+ )?(${DAY})` },
  ], { ...olympiad, city:"Puerto Real", region_hint:"AN", venue:"Escuela Superior de Ingeniería, Universidad de Cádiz", organizer:"Universidad de Cádiz",
    where:/Campus Universitario de Puerto Real/,
    description:"Fase regional de la Olimpiada Informática Española para estudiantes de Secundaria, Bachillerato y Formación Profesional." }],
  ["https://www.semanainformatica.com/", /SEMANA INFORMÁTICA/, [{ title:"Semana Informática", when:`¿Cuándo\\? (${DAY})`, edition:true }],
    { fallback_type:"conference", city:"Valencia", region_hint:"VC", venue:"Las Naves y Veles e Vents", where:/¿Dónde\? Las Naves/,
      organizer:"Colegio Oficial de Ingeniería Informática de la Comunitat Valenciana", keywords:"informática software",
      description:"Encuentro de los profesionales de la informática de la Comunitat Valenciana, con ponencias, debates y los Premios Sapiens." }],
];

export function edition(html, today, [url, is, events, { where, ...shared }]) {
  const text = textOf(html).replace(/\s+/g, " ");
  if (!is.test(text)) throw new Error(`Missing ${new URL(url).host} calendar`);
  return events.flatMap(({ title, when, edition:yearly }) => {
    const written = text.match(new RegExp(when, "iu"))?.[1];
    const dates = written && nextEdition(written, today);
    if (!dates) return [];
    const placed = where && !where.test(text) ? { ...shared, city:null, venue:null } : shared;
    return [{ source:"campus", source_id:`${url}#${title}:${dates[0].slice(0, 4)}`, url, start:dates[0], end:dates[1],
      online:false, trusted:true, ...placed, title:yearly ? `${title} ${dates[0].slice(0, 4)}` : title }];
  });
}

/** The Catalan olympiad writes the year in the heading and only the day below. */
export function catalan(html, today) {
  const text = textOf(html).replace(/\s+/g, " ");
  if (!/oiCat/.test(text)) throw new Error("Missing oiCat calendar");
  const heading = text.match(/oiCat (20\d) ?(\d) Classificatori: \p{L}+, (\d+ de \p{L}+)[^.]*\. ([^:]*) Final: \p{L}+, (\d+ de \p{L}+)\. ([^:]*?URV)?/iu);
  if (!heading) return [];
  const [, decade, digit, round, how, last, urv] = heading;
  const day = written => nextEdition(`${written} de ${decade}${digit}`, today);
  const shared = { ...olympiad, source:"campus", url:"https://olimpiada-informatica.cat/", organizer:"oiCat", region_hint:"CT", trusted:true };
  return [
    { title:"Olimpíada Informàtica de Catalunya · Classificatori", dates:day(round), online:/online/i.test(how),
      description:"Primera fase de la oiCat, presencial o en línea en contest.jutge.org." },
    { title:"Olimpíada Informàtica de Catalunya · Final", dates:day(last), online:false, city:urv ? "Tarragona" : null,
      venue:urv ? "Escola Tècnica Superior d'Enginyeria, URV" : null, description:"Final presencial de la oiCat." },
  ].flatMap(({ dates, ...event }) => dates ? [{ ...shared, ...event, source_id:event.title + dates[0].slice(0, 4), start:dates[0], end:dates[1] }] : []);
}

const REGIONALS = { andalucia:"AN", clm:"CM", galicia:"GA", madrid:"MD", murcia:"MU", valencia:"VC", multisede:null };
// The faculties that hold a regional, as its heading abbreviates them.
const FACULTIES = { UAL:"Almería", UCA:"Puerto Real", UCO:"Córdoba", UGR:"Granada", UMA:"Málaga", US:"Sevilla", UDC:"A Coruña",
  UVIGO:"Ourense", USC:"Santiago de Compostela", ESII:"Albacete", ESI:"Ciudad Real", FacSoTI:"Talavera de la Reina", UAM:"Madrid", UPV:"Valencia" };
/** AdaByron: one page per regional, empty ("Estamos en ello") until it has a date. */
export function regional(html, today, slug, url) {
  const text = textOf(html);
  if (!/AdaByron/.test(text)) throw new Error("Missing AdaByron calendar");
  const dates = /¡Estamos en ello!/.test(text) ? null : nextEdition(html, today);
  if (!dates) return [];
  const name = textOf(html.match(/<h1[^>]*>\s*[XVI]+ Edición - (?:Regional (?:de )?)?([^<]+)<\/h1>/)?.[1] ?? "") || slug;
  const places = textOf(html.match(/<h3[^>]*>((?:Multisede|Organiza)[\s\S]*?)<\/h3>/)?.[1] ?? "");
  const cities = slug === "multisede" ? [] : Object.keys(FACULTIES).filter(f => new RegExp(`\\b${f}\\b`).test(places)).map(f => FACULTIES[f]);
  return [{ source:"campus", source_id:`adabyron:${slug}:${dates[0].slice(0, 4)}`, title:`AdaByron ${dates[0].slice(0, 4)} · Regional ${name}`,
    url, start:dates[0], end:dates[1], ...(cities.length > 1 ? { cities } : { city:cities[0] ?? null }), region_hint:REGIONALS[slug], online:false,
    organizer:"AdaByron", fallback_type:"competition", registration:"restricted", trusted:true, keywords:"programación competitiva algoritmos ICPC",
    description:`Concurso universitario de programación por equipos. ${places}` }];
}

/** Deans' conference: its calendar carries the congresses of the field. */
export function coddii(data) {
  if (!Array.isArray(data?.events)) throw new Error("Missing CODDII calendar");
  return data.events.flatMap(e => {
    const title = textOf(e.title ?? "").replace(/^.{0,60}? acogerá (el|la|los|las) /, "").replace(/\s*\|\s*CODDII$/, "");
    if (!title || !e.start_date || /asamblea/i.test(title) || e.status !== "publish") return [];
    const allDay = e.all_day || /00:00:00$/.test(e.start_date);
    const at = value => allDay ? value.slice(0, 10) : value.replace(" ", "T");
    const venue = textOf(e.venue?.venue ?? "") || null;
    return [{ source:"campus", source_id:`coddii:${e.id}`, title, url:e.url, register_url:e.website || null,
      start:at(e.start_date), end:e.end_date ? at(e.end_date) : null, timezone:e.timezone || "Europe/Madrid",
      city:e.venue?.city || cityIn(venue ?? ""), venue, online:false, organizer:textOf(e.organizer?.[0]?.organizer ?? "") || null,
      description:textOf(e.description ?? ""), keywords:"informática universidad", fallback_type:"conference", trusted:true }];
  });
}

const RIOJA = "https://www.unirioja.es/actividades/categorias/dpto-matematicas-y-computacion/";
/** Pages of the computing seminar of the Universidad de La Rioja, held in Logroño since 2001. */
export function seminars(html) {
  if (!/c-actividad-bucle/.test(html)) throw new Error("Missing Universidad de La Rioja calendar");
  return [...new Set([...html.matchAll(/<a href="(https:\/\/www\.unirioja\.es\/actividades\/[^"\/]+\/)">([^<]*)<\/a>/g)]
    .filter(([, , title]) => /Seminario de Informática/.test(textOf(title))).map(([, url]) => url))];
}

const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function seminar(html, today, url) {
  const title = textOf(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "").replace(/ - Universidad de La Rioja$/, "");
  const found = textOf(html).replace(/\s+/g, " ").match(/(\d{1,2}) (\p{L}{3}) (20\d\d) (?:\d{1,2} \p{L}{3} 20\d\d )?(\d{1,2}:\d\d) horas (.{3,120}?) Descripción (.{0,600})/u);
  const month = SHORT.indexOf(found?.[2].toLowerCase()) + 1;
  if (!title || !month) throw new Error("Missing Universidad de La Rioja seminar");
  const day = `${found[3]}-${String(month).padStart(2, "0")}-${found[1].padStart(2, "0")}`;
  if (day < today) return [];
  return [{ source:"campus", source_id:url, title, url, start:`${day}T${found[4].padStart(5, "0")}`, timezone:"Europe/Madrid", online:false,
    city:"Logroño", region_hint:"RI", venue:found[5], organizer:"Universidad de La Rioja", description:found[6], keywords:"informática",
    free:/Entrada libre/i.test(textOf(html)) || null, fallback_type:"talk", trusted:true }];
}

export async function crawl(http, now) {
  const today = dayOf(now), web = polite(http);
  const month = Number(today.slice(5, 7)), year = Number(today.slice(0, 4)) + (month > 8 ? 1 : 0);
  const targets = [
    ...PAGES.map(page => async () => edition(await web.text(page[0]), today, page)),
    async () => catalan(await web.text("https://olimpiada-informatica.cat/"), today),
    async () => coddii(await web.json(`https://www.coddii.org/wp-json/tribe/events/v1/events?start_date=${today}&per_page=50`)),
    async () => {
      const urls = seminars(await web.text(RIOJA)).slice(0, 5), events = [];
      for (const url of urls) events.push(...seminar(await web.text(url), today, url));
      return events;
    },
    // The regionals run from February to April.
    ...(month > 11 || month < 6 ? Object.keys(REGIONALS) : []).map(slug => {
      const url = `https://ada-byron.es/${year}/reg/${slug}/`;
      return async () => regional(await web.text(url), today, slug, url);
    }),
  ];
  return collect("Campus", targets, async (read, add) => add(await read()), { separateHosts:true, allowGone:true });
}
