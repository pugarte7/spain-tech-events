// University and regional competitions. Keep participation requirements
// distinct from the existence of a public announcement.
import { canonicalCity, dayOf, norm, regionOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { textOf } from "../html.mjs";
import { MONTHS, nextEdition } from "./confsites.mjs";

const LEAGUE = "https://web.guardiacivil.es/es/destacados/national-cyberleague/fase-clasificatoria/index.html";
export function cyberLeague(html) {
  const year = textOf(html).match(/edición \((20\d\d)\). El desarrollo de esta fase clasificatoria/i)?.[1];
  if (!year) throw new Error("Missing Ciberliga edition");
  const events = [];
  for (const [,item] of html.matchAll(/<li>(.*?)<\/li>/gs)) {
    const row = textOf(item).replace(/ ,/g,",").match(/^(.+?), del (\d+)(?: de (\w+))? al (\d+) de (\w+)\.?$/i);
    if (!row) continue;
    const [,area,first,m1,last,m2] = row;
    const names = area.replace("Castilla y León","Castilla-León").split(/, | e | y /).map(n => n.replace("Castilla-León","Castilla y León"));
    const regions = names.map(name => regionOf(name.replace("Castilla La Mancha","Castilla-La Mancha").replace(/^Principado de /,"")));
    if (regions.some(r => !r)) continue;
    const date = (d,m) => [year,String(MONTHS[m]).padStart(2,"0"),d.padStart(2,"0")].join("-");
    if (!MONTHS[m2] || (m1 && !MONTHS[m1])) continue;
    // One listing per published window, even if several regions share it.
    // Schools choose the exact session. There is no public physical venue.
    events.push({ source:"ciberliga", source_id:year + "/" + area, url:LEAGUE,
      title:"Ciberliga · Fase clasificatoria · " + area, start:date(first,m1 ?? m2), end:date(last,m2),
      region_hint:regions.length === 1 ? regions[0] : null, regions, online:true,
      organizer:"Guardia Civil", registration:"restricted", trusted:true, fallback_type:"competition",
      keywords:"ciberseguridad National Cyber League", description:"Periodo de la fase clasificatoria para centros educativos participantes. La sesión concreta depende del centro." });
  }
  if (!events.length) throw new Error("Missing Ciberliga schedule");
  return events;
}
export const qualifiers = async http => cyberLeague(await http.text(LEAGUE));

const ROOT = "https://firstlegoleague.soy/";
const EXCEPTIONS = [
  [/San Vicente del Raspeig/i,"Sant Vicent del Raspeig"], [/Villanueva de Gállego/i,"Villanueva de Gállego"],
  [/Gijón/i,"Gijón"], [/Universidad de la Laguna/i,"La Laguna"], [/Ferrol/i,"Ferrol"],
  [/Cartagena/i,"Cartagena"], [/Tudela/i,"Tudela"], [/Fira Reus/i,"Reus"],
];
export function lego(html,url,year) {
  const events = [];
  if (!html.includes("elementor-accordion-title")) throw new Error("Missing FLL tournaments");
  for (const card of html.split(/class="elementor-accordion-item">/).slice(1)) {
    const heading = textOf(card.match(/class="elementor-accordion-title"[^>]*>(.*?)<\/a>/s)?.[1]);
    const match = heading.match(/^FLL (.+?)\s*[-–]\s*(\d{1,2}) (enero|febrero|marzo|abril)$/i);
    if (!match || /andorra/i.test(heading)) continue;
    const [, name, day, month] = match;
    const date = year + "-" + String(MONTHS[norm(month)]).padStart(2,"0") + "-" + day.padStart(2,"0");
    // Match the date in the Challenge / Explore row too. Ignore old pages
    // and headings that disagree with the published edition or are TBC.
    const details = textOf(card).split(/CONTACTO/i)[0];
    const stamp = new RegExp("\\b0?" + Number(day) + " (?:de )?" + month + " (?:de )?" + year + "\\b","i");
    if (!stamp.test(details)) continue;
    const venue = details.split(/DIRECCI[OÓ]N DE CELEBRACI[OÓ]N\s*:\s*/i)[1]?.trim();
    const online = /\bonline\b/i.test(name);
    const city = online ? null : EXCEPTIONS.find(([re]) => re.test(venue))?.[1] ??
      canonicalCity(name.replace(/^Euskadi\s*–\s*|^UPC /,"").split(" ")[0]);
    if (!online && !regionOf(city)) continue;
    const anchor = card.match(/id="(elementor-tab-title-\d+)"/)?.[1];
    if (!anchor) continue;
    events.push({ source:"firstlegoleague", source_id:year + "/" + name, url:url + "#" + anchor,
      title:"FIRST LEGO League · " + name, organizer:"FIRST LEGO League Spain", start:date, city, online,
      venue:!online && venue && !/pendiente|@/i.test(venue) ? venue : null, trusted:true, fallback_type:"competition",
      registration:"restricted", keywords:"FLL STEM programación robótica LEGO", description:"Competición de robótica por equipos escolares. Consulta las categorías, edades y requisitos de inscripción en la sede." });
  }
  return events;
}

export async function first(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const year = Number(today.slice(0,4));
  const html = await http.text(ROOT);
  const links = [...html.matchAll(/href="(https:\/\/firstlegoleague\.soy\/eventos-locales-(20\d\d)-(\d\d)-[\w-]+\/)"/g)];
  const editions = new Map(links.map(([,url,start]) => [url, Number(start)+1]));
  const results = [];
  for (const [url,edition] of editions) {
    if (edition < year || (edition === year && today.slice(5,7) > "04") || edition > year + 1) continue;
    results.push(...lego(await http.text(url),url,edition));
  }
  if (!editions.size) throw new Error("Missing FLL schedule");
  return results;
}

// Match only the announcement of the actual test. Every regional page also
// gives dates for registration, training, the national final and past editions.
const ROUNDS = [
  ["Madrid","https://olimpiada-informatica.madrid/", "MD", /(?:viernes|jueves) \d+ y (?:viernes|sábado) \d+ de \w+ de 20\d\d/i, "Madrid"],
  ["Castilla y León","https://oicyl.es/", "CL", /Cuándo \d+ de \w+ de 20\d\d/i, "Burgos"],
  ["Comunitat Valenciana","https://eps.ua.es/es/ingenieria-informatica/olimpiadas/", "VC", /se celebrará el \d+ de \w+ de 20\d\d en una modalidad de doble sede/i, ["Alicante","Valencia"]],
  ["Málaga","https://www.uma.es/etsi-informatica/info/132326/olimpiada-informatica-de-malaga/","AN", /Prueba presencial \w+ \d+ de \w+ de 20\d\d/i, "Málaga"],
  ["Galicia","https://oig.gal/","GA", /desarrollará de manera presencial el \w+ \d+ de \w+ de 20\d\d/i],
  ["Illes Balears","https://olimpiadainformatica.uib.es/","IB", /se celebrará el día \d+ de \w+ de 20\d\d/i, "Palma"],
  ["Cantabria","https://olimpiadainformatica.unican.es/","CB", /Informática de Cantabria se celebrará el \d+ de \w+ de 20\d\d/i, "Santander"],
  ["Murcia","https://olimpiada.inf.um.es/","MU", /Concurso de Programación Este concurso tendrá lugar el \d+ de \w+ de 20\d\d/i, "Murcia"],
  ["Melilla","https://oicam.iesleopoldoqueipo.com/","ML", /Regional de Melilla .{1,50}?\bel \d+ de \w+ de 20\d\d/i, "Melilla"],
];
export function olympiad(name, url, region, sentence, place, today) {
  if (!sentence) return [];
  const dates = nextEdition(sentence.replace(/ y (?:sábado|viernes|el) /i," y "), today);
  if (!dates) return [];
  return [{ source:"olimpiadas", source_id:url + "/" + dates[0].slice(0,4), url, start:dates[0], end:dates[1],
    title:name ? "Olimpiada Informática · " + name : "Olimpiada Informática Española · Final nacional",
    ...(Array.isArray(place) ? {cities:place} : {city:place}), region_hint:region,
    registration:"restricted", keywords:"OIE programación algoritmos", trusted:true, fallback_type:"competition",
    description:"Competición de programación para estudiantes. Consulta los requisitos de participación y clasificación en la página de la organización." }];
}
export async function rounds(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const year = Number(today.slice(0,4)) + (today.slice(5,7) > "06" ? 1 : 0);
  const national = ["", "https://www." + year + ".olimpiada-informatica.org/", "IB", /Entre el \d+ y el \d+ de \w+ de 20\d\d/i,"Palma"];
  return collect("olimpiadas", [...ROUNDS, national], async ([name, url, region, re, place], add) => {
    const text = textOf(await http.text(url));
    if (!name && !text.includes("Universitat de les Illes Balears")) return add([]);
    // A rotating venue must be confirmed again in the current announcement.
    if (name === "Castilla y León" && !text.includes("Universidad de Burgos")) place = null;
    if (Array.isArray(place) && !place.every(p => text.includes("Universidad de " + p))) place = null;
    add(olympiad(name,url,region,text.match(re)?.[0],place,today));
  }, {separateHosts:true});
}
