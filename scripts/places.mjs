// Writes data/places.json: the other names of every municipality, province, region
// and island of Spain, their population, the comarcas and the airport codes, all from
// Wikidata (CC0). Which municipalities make each island and coast comes from a PDF of
// the INE, read once: this keeps those lists as the file has them. By hand, when a name
// is missing:  node scripts/places.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { plainWords } from "../api/_classify.js";

const FILE = new URL("../data/places.json", import.meta.url);
const municipalities = JSON.parse(readFileSync(new URL("../data/municipalities.json", import.meta.url), "utf8"));
const previous = JSON.parse(readFileSync(FILE, "utf8"));
const LANGS = ["es", "ca", "gl", "eu", "ast", "an", "oc", "ext", "en", "fr", "de", "it", "pt", "mul"];
const NAMES = `{ ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name } FILTER(lang(?name) IN (${LANGS.map((l) => `"${l}"`).join(",")}))`;

// Five at a time, since the service is shared. It sometimes cuts an answer short: that is asked again.
let free = 5;
const waiting = [];
async function ask(query, tries = 5) {
  if (!free) await new Promise((go) => waiting.push(go)); else free--;
  let rows, problem;
  try {
    const response = await fetch("https://query.wikidata.org/sparql", { method: "POST", signal: AbortSignal.timeout(25_000),
      headers: { Accept: "application/sparql-results+json", "User-Agent": "places-build/1.0" }, body: new URLSearchParams({ query }) });
    if (response.ok) rows = (await response.json()).results.bindings; else problem = response.status;
  } catch (e) { problem = e.message; }
  waiting.length ? waiting.shift()() : free++;
  if (rows) return rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.value])));
  if (tries < 2) throw new Error(`Wikidata: ${problem}`);
  await new Promise((done) => setTimeout(done, 3000));
  return ask(query, tries - 1);
}
const each = async (list, size, query) => (await Promise.all(Array.from({ length: Math.ceil(list.length / size) }, (_, i) => ask(query(list.slice(i * size, i * size + size)))))).flat();

// "Provincia de Soria" and "Soria Province" are the resolver's work, and "Granada (provincia)" is "Granada".
const GENERIC = /^(?:provincia|provincie|province|provinz|region|regione|comunidad autonoma|comunitat autonoma|autonome gemeinschaft|autonomous community|communaute autonome|comunita autonoma|community|comunidad|comunitat|comunidade|municipio|municipi|municipality|commune|concejo|conceyu|concello|ciudad|ciudade?|cidade|ciutat|city|ville|stadt|villa|vila|town|isla|isola|illa|ilha|ile|island|insel|comarca|cuadrilla) (?:de los |de las |de la |de l |de |del |des |d |di |do |da |dos |das |von |of |of the )?(?=\w)| (?:province|provincia|probintzia|municipality|municipio|city|stadt|udalerria|uhartea|comarca|eskualdea|autonomous community)$/;
const usable = (name) => /^[\p{Script=Latin}\p{M}\d\s.,'’·/()–-]+$/u.test(name);
export function keysOf(names, own = "") {
  const keys = new Set();
  for (const name of names) {
    if (!usable(name)) continue;
    for (const part of [name.replace(/\s*\([^)]*\)/g, ""), ...(/\s*\/\s*/.test(name) ? name.split("/") : [])]) {
      const key = plainWords(part.replace(/·/g, "")).replace(GENERIC, "").trim();
      if (key.length > 2 && !/\d/.test(key) && key.split(" ").length < 8) keys.add(key);
    }
  }
  keys.delete(own);
  return [...keys].sort();
}
const group = (rows, key) => rows.reduce((map, row) => map.set(row[key], [...(map.get(row[key]) ?? []), row]), new Map());

const rows = Object.values(municipalities).flat(), codes = rows.map(([, code]) => code);
const official = new Map(rows.map(([name, code]) => [code, plainWords(name)])), owned = new Set(official.values());
const values = (list) => list.map((c) => `"${c}"`).join(" "), items = (list) => list.map((q) => `wd:${q}`).join(" ");
// The INE's islands and coasts, with the item that has their names. Two have none.
const ITEMS = { Mallorca: "Q8828", Menorca: "Q52636", Ibiza: "Q52631", Tenerife: "Q40846", "Gran Canaria": "Q178925", Lanzarote: "Q182432",
  Fuerteventura: "Q192534", "La Palma": "Q201689", "La Gomera": "Q105967", "El Hierro": "Q1036287",
  "Costa de Almería": "Q1053277", "Costa de la Luz": "Q1136410", "Costa del Sol": "Q215254", "Costa Verde": "Q20016801", "Costa del Garraf": "Q456084",
  "Costa del Maresme": "Q519659", "Costa Brava": "Q216884", "Costa Daurada": "Q3156566", "Costa Blanca": "Q918717", "Costa del Azahar": "Q1059586",
  "Costa de Valencia": "Q97177767", "Costa da Morte": "Q1136401", "Rías Altas": "Q1814099", "Rías Baixas": "Q1482982", "A Mariña": "Q6491616",
  "Costa Cálida": "Q932376", "Costa Vasca": "Q1136385", Pirineos: "Q12431" };
// The comarcas of Catalonia, Andalusia, the Valencian Community, Galicia, the Basque Country and Navarre: elsewhere the list is not complete.
const COMARCAS = ["Q937876", "Q3141478", "Q766277", "Q5150550", "Q1215981", "Q5150553", "Q1227095", "Q2469744"];

// "Marsella" is a city and not a mistake for Marbella. These names only stop the resolver from correcting them.
const written = (sites) => `?item wikibase:sitelinks ?sites . FILTER(?sites > ${sites})`;
const FOREIGN = ["?item wdt:P31 wd:Q3624078", "?country wdt:P31 wd:Q3624078 ; wdt:P36 ?item",
  // Every kind of city, the American ones, communes and municipalities with as much written about them, and the towns of Portugal.
  `?item wdt:P31/wdt:P279* wd:Q515 . ${written(40)}`, `?item wdt:P31 wd:Q1093829 . ${written(90)}`,
  ...["Q484170", "Q747074", "Q13218391", "Q15273785"].map((type) => `?item wdt:P31 wd:${type} . ${written(90)}`),
  `?item wdt:P17 wd:Q45 ; wdt:P1082 [] . ${written(40)}`];
const abroadNames = async () => {
  const found = (await each(FOREIGN, 1, ([where]) => `SELECT DISTINCT ?item WHERE { ${where} }`)).map((r) => r.item.split("/").pop());
  return each([...new Set(found)], 400, (list) => `SELECT DISTINCT ?name WHERE { VALUES ?item { ${items(list)} } FILTER NOT EXISTS { ?item wdt:P17 wd:Q29 }
    FILTER(?item != wd:Q29) ?item rdfs:label ?name . FILTER(lang(?name) IN ("es", "ca", "en")) }`);
};

const [named, people, iso, called, held, flights, foreign] = await Promise.all([
  each(codes, 200, (list) => `SELECT ?code ?name WHERE { VALUES ?code { ${values(list)} } ?item wdt:P772 ?code . ${NAMES} }`).then((r) => group(r, "code")),
  each(codes, 200, (list) => `SELECT ?code ?n ?date WHERE { VALUES ?code { ${values(list)} } ?item wdt:P772 ?code ; p:P1082 ?s . ?s ps:P1082 ?n . OPTIONAL { ?s pq:P585 ?date } }`).then((r) => group(r, "code")),
  ask(`SELECT ?code ?name WHERE { ?item wdt:P300 ?code . FILTER(STRSTARTS(?code, "ES-")) ${NAMES} }`).then((r) => group(r, "code")),
  ask(`SELECT ?item ?name WHERE { VALUES ?item { ${items(Object.values(ITEMS))} } ${NAMES} }`).then((r) => group(r, "item")),
  each(COMARCAS, 1, (list) => `SELECT DISTINCT ?item ?code WHERE { ?item wdt:P31 ${items(list)} .
    { ?town wdt:P131 ?item } UNION { ?item wdt:P150 ?town } UNION { ?item wdt:P527 ?town } ?town wdt:P772 ?code . FILTER(STRLEN(?code) = 5) }`).then((r) => group(r, "item")),
  ask(`SELECT DISTINCT ?iata ?code WHERE { ?item wdt:P238 ?iata ; wdt:P17 wd:Q29 ; wdt:P931 ?town . ?town wdt:P772 ?code . FILTER(STRLEN(?code) = 5) }`),
  abroadNames(),
]);
const towns = Object.fromEntries(codes.map((code) => {
  const latest = (people.get(code) ?? []).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.n - a.n)[0];
  // A town's own name is never another town's nickname.
  return [code, [Number(latest?.n ?? 0), ...keysOf((named.get(code) ?? []).map((r) => r.name), official.get(code)).filter((k) => !owned.has(k))]];
}));

const divisions = Object.fromEntries([...iso].sort().map(([code, list]) => [code.slice(3), keysOf(list.map((r) => r.name))]));

const renamed = (areas) => Object.fromEntries(Object.entries(areas).map(([name, area]) => [name, { ...area,
  names: ITEMS[name] ? keysOf(called.get(`http://www.wikidata.org/entity/${ITEMS[name]}`).map((r) => r.name), plainWords(name)).filter((k) => !owned.has(k) || name === "Ibiza") : [] }]));

// Aliases that are ordinary words, such as "norte" for the Sierra Morena of Seville.
const COMMON = /^(?:mesa|norte|sur|este|oeste|centro|costa|litoral|loma|montes|villas|barranca|marina|baches)$/;
const comarcas = [...held].map(([item, list]) => [item, list.map((r) => r.code).filter((c) => official.has(c)).sort()]).filter(([, list]) => list.length > 2);
const known = group(await each(comarcas.map(([item]) => item.split("/").pop()), 50, (list) =>
  `SELECT ?item ?own ?name WHERE { VALUES ?item { ${items(list)} } ?item rdfs:label ?own . FILTER(lang(?own) = "es") ${NAMES} }`), "item");
const titled = comarcas.filter(([item]) => known.has(item)).map(([item, list]) => {
  const names = known.get(item), name = names[0].own.replace(/^Comarca (?:metropolitana )?(?:del |de la |de |d')/i, "").replace(/\s*\([^)]*\)/, "");
  return { name: name[0].toUpperCase() + name.slice(1), names: keysOf(names.map((n) => n.name), plainWords(name)).filter((k) => !COMMON.test(k)), towns: list };
}).sort((a, b) => a.name.localeCompare(b.name, "es"));

const airports = Object.fromEntries([...group(flights, "iata")].sort().map(([iata, list]) =>
  [iata.toLowerCase(), list.map((r) => r.code).filter((c) => official.has(c)).sort((a, b) => towns[b][0] - towns[a][0])[0]]).filter(([, code]) => code));

const abroad = keysOf(foreign.map((r) => r.name)).filter((key) => !owned.has(key) && !COMMON.test(key));

const line = (object) => Object.entries(object).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n");
writeFileSync(FILE, `{"read":"${new Date().toISOString().slice(0, 10)}",\n"towns":{\n${line(towns)}},\n"divisions":{\n${line(divisions)}},\n"islands":{\n${line(renamed(previous.islands))}},\n"areas":{\n${line(renamed(previous.areas))}},\n` +
  `"comarcas":[\n${titled.map((c) => JSON.stringify(c)).join(",\n")}],\n"airports":${JSON.stringify(airports)},\n"abroad":${JSON.stringify(abroad)}}\n`);
console.log({ towns: codes.length, names: Object.values(towns).reduce((n, t) => n + t.length - 1, 0), unpeopled: Object.values(towns).filter(([n]) => !n).length, comarcas: titled.length, airports: Object.keys(airports).length, abroad: abroad.length });
