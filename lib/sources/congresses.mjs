// Congresses that announce their next edition on their own site and in none of
// the directories already read. Every page must still say its name, its city
// and a whole date, in the sentence kept here, or it is left out that day.
import { dayOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { structured } from "./organisers.mjs";

const MONTH_WORDS = [
  "january|jan|enero|ene|gener|gen|urtarrila", "february|feb|febrero|febrer|otsaila", "march|mar|marzo|març|martxoa",
  "april|apr|abril|abr|apirila", "may|mayo|maig|maiatza", "june|jun|junio|juny|ekaina", "july|jul|julio|juliol|uztaila",
  "august|aug|agosto|ago|agost|abuztua", "september|sept|sep|septiembre|setiembre|setembre|set|iraila",
  "october|oct|octubre|urria", "november|nov|noviembre|novembre|azaroa", "december|dec|diciembre|dic|desembre|des|abendua",
];
const NAMES = MONTH_WORDS.join("|").split("|").sort((a, b) => b.length - a.length).join("|");
const NUMBER = "\\d{1,2}(?:st|nd|rd|th|º)?(?!\\d)";
const FILLER = "de|del|al|a|y|i|and|to|of|the|el|(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|mon|tues|wednes|thurs|fri|satur|sun)(?:day)?";
const GAP = "[\\s.,/&|–—-]";
/** A date or range with its year: "9 - 10 SEPT 2027", "May 6–8, 2027", "31 marzo - 2 abril 2027". */
export const DATES = `(?<![\\p{L}\\d])(?:${NUMBER}|(?:${NAMES})(?!\\p{L}))(?:${GAP}*(?:${NUMBER}|(?:${NAMES}|${FILLER})(?!\\p{L})))*${GAP}+20\\d\\d(?!\\d)`;
const monthOf = word => MONTH_WORDS.findIndex(names => names.split("|").includes(word)) + 1;
const iso = (year, month, day) => {
  const text = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(text + "T00:00:00Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
};

/** [start, end] of one written date, or null when its parts do not add up. */
export function span(text) {
  const words = String(text).toLowerCase().match(new RegExp(`20\\d\\d|\\d{1,2}|(?<!\\p{L})(?:${NAMES})(?!\\p{L})`, "gu")) ?? [];
  const year = words.at(-1);
  if (!/^20\d\d$/.test(year ?? "")) return null;
  const parts = words.slice(0, -1).map(word => /^\d/.test(word) ? { day:Number(word) } : { month:monthOf(word) });
  const months = parts.filter(p => p.month), days = parts.filter(p => p.day);
  if (!months.length || months.length > 2 || !days.length) return null;
  if (months.length === 1) {
    if (days.some((p, i) => i && p.day <= days[i - 1].day)) return null;
    const start = iso(year, months[0].month, days[0].day), end = iso(year, months[0].month, days.at(-1).day);
    return start && end && [start, end];
  }
  // Two months: each day belongs to the month on its own side.
  const second = parts.indexOf(months[1]), monthFirst = Boolean(parts[0].month);
  const cut = monthFirst ? second : parts.indexOf(months[0]);
  const left = parts.filter((p, i) => p.day && i < cut), right = parts.filter((p, i) => p.day && i > cut);
  if (!left.length || !right.length) return null;
  const start = iso(year, months[0].month, left[0].day), end = iso(year, months[1].month, right.at(-1).day);
  return start && end && start <= end ? [start, end] : null;
}

// `when` is the sentence with the date. Where a page puts the year first
// ("TLP Tenerife 2027 Del 14 al 18 de julio"), the two parts are named apart.
export const PAGES = [
  { url:"https://eblockchainconvention.com/", title:"European Blockchain Convention", city:"Barcelona", keywords:"blockchain web3 fintech",
    when:"European Blockchain Convention \\| DATES \\| Barcelona" },
  { url:"https://www.offf.barcelona/", title:"OFFF Barcelona", city:"Barcelona", venue:"Disseny Hub Barcelona", keywords:"diseño digital creatividad motion",
    when:"Disseny Hub Barcelona DATES" },
  { url:"https://sonar.es/es/programa/sonar-d", title:"Sónar+D", city:"Barcelona", keywords:"creatividad digital tecnología música inteligencia artificial",
    when:"DATES Barcelona", where:/Sónar\+D/ },
  { url:"https://greencities.fycma.com/", title:"Greencities", city:"Málaga", venue:"FYCMA", keywords:"smart city movilidad ciudades inteligentes",
    when:"Greencities 20\\d\\d se celebrará del DATES", where:/29006 Málaga/ },
  { url:"https://www.emobilityworldcongress.com/", title:"eMobility Expo World Congress", city:"Málaga", venue:"FYCMA", keywords:"movilidad eléctrica conectada",
    when:"DATES \\| Málaga - FYCMA", where:/eMobility Expo World Congress/ },
  { url:"https://www.tlptenerife.com/", title:"TLP Tenerife", city:"Santa Cruz de Tenerife", venue:"Recinto Ferial de Tenerife", keywords:"LAN party videojuegos innovación",
    when:"TLP Tenerife (?<year>20\\d\\d) Del (?<days>\\d+ al \\d+ de \\p{L}+)", where:/Recinto Ferial de Tenerife/ },
  { url:"https://iwann.uma.es/", title:"IWANN · International Work-Conference on Artificial Neural Networks", city:"Puerto de la Cruz", keywords:"redes neuronales inteligencia artificial machine learning",
    when:"Puerto de la Cruz, Tenerife, Spain, DATES", where:/IWANN/ },
  { url:"https://spain.measurecamp.org/", title:"MeasureCamp Spain", city:"Madrid", venue:"Talent Garden", keywords:"analítica digital datos martech",
    when:"DATES Starting at \\S+ Talent Garden .{1,40} Madrid, Spain", where:/MeasureCamp Spain/ },
  { url:"https://energytechsummit.com/", title:"Energy Tech Summit", city:"Bilbao", keywords:"climate tech energía startups",
    when:"DATES \\| BILBAO, SPAIN", where:/Energy Tech Summit/ },
  { url:"https://www.tisglobalsummit.com/", title:"Tourism Innovation Summit", city:"Sevilla", venue:"FIBES", keywords:"travel tech turismo digital",
    when:"DATES SEVILLE-FIBES", where:/Tourism Innovation Summit/ },
  { url:"https://www.eamt2027.org/", title:"EAMT · European Association for Machine Translation", city:"Barcelona", keywords:"traducción automática NLP inteligencia artificial",
    when:"Association for Machine Translation Barcelona, DATES" },
  { url:"https://digitaltwins.theiet.org/dta-europe-2027", title:"Digital Twins and Applications Europe", city:"Madrid", keywords:"gemelos digitales IoT simulación",
    when:"DATES \\| Madrid, Spain", where:/Digital Twins and Applications Europe/ },
  { url:"https://congreso.novagob.org/", title:"Congreso de Innovación Pública NovaGob", city:"Málaga", keywords:"administración digital innovación pública",
    when:"Málaga, DATES", where:/Congreso de Innovación Pública/ },
  { url:"https://www.cnis.es/", title:"CNIS · Congreso Nacional de Innovación y Servicios Públicos", city:"Madrid", venue:"La Nave", keywords:"administración digital innovación pública",
    when:"se celebrará los días DATES en La Nave \\(Madrid\\)" },
  { url:"https://madridtechweek.es/", title:"Madrid Tech Week", city:"Madrid", keywords:"tecnología startups",
    when:"MADRID TECH WEEK \\| DATES" },
  { url:"https://www.horizondeeptech.com/", title:"Horizon Deep Tech Summit", city:"Madrid", keywords:"deep tech startups inversión",
    when:"DATES · Madrid, Spain", where:/Horizon Deep Tech Summit/ },
  { url:"https://sssif.com/", title:"SSSIF · Small Satellites & Services International Forum", city:"Málaga", keywords:"espacio satélites new space",
    when:"SSSIF DATES", where:/20\d\d IN MALAGA, SPAIN/i },
  { url:"https://www.b-venture.com/que-es/", title:"B-Venture", city:"Bilbao", venue:"Palacio Euskalduna", keywords:"startups emprendimiento inversión",
    when:"Euskalduna Jauregia Bilbao \\| DATES", where:/B-Venture/ },
  { url:"https://www.iese.edu/school-founders/iese-founders-forum-YEAR/", title:"IESE Founders Forum", city:"Barcelona", venue:"IESE Barcelona", keywords:"startups emprendimiento",
    when:"Annual Gathering DATES IESE Barcelona Campus" },
  { url:"https://www.revolutionbanking.es/", title:"Revolution Banking", city:"Madrid", venue:"Riyadh Air Metropolitano", keywords:"fintech banca inteligencia artificial",
    when:"DATES · Riyadh Air Metropolitano", where:/Edición · Madrid / },
  { url:"https://www.rebuildexpo.com/", title:"REBUILD · Congreso de Arquitectura Avanzada y Construcción 4.0", city:"Madrid", venue:"IFEMA", keywords:"construcción digital BIM industrialización",
    when:"\\| DATES \\| IFEMA Madrid", where:/REBUILD/ },
  { url:"https://www.advancedmanufacturingmadrid.com/es/", title:"Advanced Manufacturing Madrid", city:"Madrid", venue:"IFEMA", keywords:"industria 4.0 robótica impresión 3D",
    when:"DATES IFEMA, Madrid", where:/Advanced Manufacturing Madrid/ },
  { url:"https://www.martech-workshop.org.sarti.webs.upc.edu/index.php", title:"MARTECH · International Workshop on Marine Technology", city:"Málaga", keywords:"tecnología marina robótica sensores",
    when:"International Workshop on Marine Technology DATES Málaga, Spain" },
  { url:"https://wtmc.info/index.html", title:"WTMC · Workshop on Traffic Measurements for Cybersecurity", city:"Madrid", keywords:"ciberseguridad redes investigación",
    when:"Date \\p{L}+, DATES Location Madrid, Spain", where:/Traffic Measurements for Cybersecurity/ },
  { url:"https://www.globalgamesforum.com/barcelona", title:"Gamesforum Barcelona", city:"Barcelona", venue:"InterContinental Barcelona", keywords:"videojuegos móviles marketing monetización",
    when:"Events Barcelona - DATES", where:/InterContinental Barcelona/ },
  { url:"https://qexpo.org/", title:"Q-Expo", city:"San Sebastián", venue:"Kursaal", keywords:"computación cuántica quantum industria",
    when:"Kursaal, San Sebastián DATES" },
  { url:"https://www.qubevents.com/nextgen-payments-regtech-barcelona", title:"NextGen Payments & RegTech Forum Barcelona", city:"Barcelona", venue:"W Barcelona", keywords:"fintech pagos regtech",
    when:"NextGen Payments & RegTech Forum DATES \\| W Hotel - Barcelona, Spain" },
  { url:"https://www.iccbdc.org/", title:"ICCBDAI · International Conference on Cloud Computing, Big Data and AI", city:"Alcalá de Henares", venue:"Universidad de Alcalá", keywords:"cloud big data inteligencia artificial",
    when:"held at University of Alcalá, Madrid, Spain during DATES", where:/ICCBDAI/ },
  { url:"https://www.ecosystem.live/YEAR/attend", title:"ECOSYSTEM Summit", city:"Barcelona", venue:"Norrsken House Barcelona", keywords:"startups tecnología impacto",
    when:"DATES Norrsken House, Barcelona", where:/ECOSYSTEM SUMMIT/i },
  { url:"https://conferenziaworld.com/ai-regulations-technology-summit/", title:"AI Technology Summit", city:"Barcelona", keywords:"inteligencia artificial regulación",
    when:"DATES / Barcelona, Spain", where:/AI Technology Summit/ },
  { url:"https://bcombinator.com/en/ai-day_bcombinator/", title:"AI Day @Bcombinator", city:"Barcelona", keywords:"inteligencia artificial agentes startups",
    when:"Date (?:\\p{L}+ )?DATES Time", where:/AI Day @Bcombinator/ },
  { url:"https://aifilmfest.net/", title:"AI FilmFest", city:"Málaga", venue:"Polo Digital", keywords:"cine inteligencia artificial generativa",
    when:"live event in Málaga \\(Spain\\) from DATES", where:/AI Filmfest/i },
];

// The same check on pages that carry schema.org data.
const STRUCTURED = [
  ["https://wobitcoin.org/", /Watch out, Bitcoin/i, "Madrid", /Madrid/, "bitcoin blockchain"],
  ["https://ibizatechforum.com/", /^Ibiza Tech Forum/, "Ibiza", /Ibiza/, "startups inversión tecnología"],
  ["https://iated.org/edulearn/", /^EDULEARN\d\d/, "Palma", /Palma/, "edtech tecnología educativa e-learning"],
  ["https://indico.cern.ch/event/1735622/", /AGENTIC AI, GIGANTIC AIMS/i, "Barcelona", /Barcelona/, "inteligencia artificial agentes LLM física"],
];

export function announced(page, html, today) {
  const text = textOf(html);
  if (page.where && !page.where.test(text)) return null;
  const found = text.match(new RegExp(page.when.replace("DATES", `(?<dates>${DATES})`), "iu"))?.groups;
  const dates = found && span(found.dates ?? `${found.days} ${found.year}`);
  if (!dates || dates[1] < today) return null;
  return { title:`${page.title} ${dates[0].slice(0, 4)}`, start:dates[0], end:dates[1], city:page.city, venue:page.venue };
}

/** TechMeetups runs tech job fairs all over Europe; the clock tells which are
 * here, since its venues do not always name the country. */
export function jobFairs(json) {
  if (!Array.isArray(json?.events)) throw new Error("Missing TechMeetups calendar");
  return json.events.filter(e => e.timezone === "Europe/Madrid" && e.venue?.city).map(e => ({ title:textOf(e.title), start:e.start_date.replace(" ", "T"),
    end:e.end_date?.replace(" ", "T"), timezone:e.timezone, city:e.venue.city, venue:textOf(e.venue.venue), address:e.venue.address, url:e.url,
    organizer:"TechMeetups", keywords:"empleo tech hiring startups", fallback_type:"event" }));
}

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const targets = [
    ...PAGES.map(page => ({ url:page.url.replace("YEAR", today.slice(5) > "06-30" ? Number(today.slice(0, 4)) + 1 : today.slice(0, 4)),
      read:html => [announced(page, html, today)].map(e => e && { ...e, keywords:page.keywords }) })),
    ...STRUCTURED.map(([url, name, city, place, keywords]) => ({ url,
      read:html => [structured(html, name, city, place)].map(e => e && { ...e, title:e.title.replace(/\.$/, ""), keywords }) })),
    { url:`https://techmeetups.com/wp-json/tribe/events/v1/events?per_page=50&start_date=${today}`, read:json => jobFairs(JSON.parse(json)) },
  ];
  // Every page is on its own host, so they are asked for side by side.
  const pages = new Map(targets.map(target => [target, http.text(target.url).then(html => ({ html }), error => ({ error }))]));
  return collect("congresses", targets, async (target, add) => {
    const { html, error } = await pages.get(target);
    if (error) throw error;
    add(target.read(html).filter(e => e?.start && (e.end ?? e.start).slice(0, 10) >= today).map(e => ({
      fallback_type:"conference", ...e, url:e.url ?? target.url, source:"congresses", source_id:`${e.url ?? target.url}|${e.title}|${e.start.slice(0, 10)}`,
      country:"ES", trusted:true })));
  }, { separateHosts:true, allowGone:true });
}
