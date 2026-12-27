// What place a person means. Every search asks here: the city, region and province of the
// tools, /api/events and the cards, the centre of a radius and the places inside a query.
//
//   resolve("Donosti")          -> San Sebastián
//   resolve("Bilbao, Spain")    -> Bilbao
//   resolve("Bilvao")           -> Bilbao, with corrected: true
//   resolve("Alcalá")           -> options: Alcalá de Henares, Alcalá de Guadaíra
//
// The order is what keeps a small town from turning into a big one: a place's own name, then
// its other names, then the short form of a longer name, and only when nothing has that name,
// a spelling mistake. The names are in data/places.json (scripts/places.mjs).
import dictionary from "../data/places.json" with { type: "json" };
import { PLACES, plainWords } from "./_classify.js";
import { MORE_PLACES, REGIONS as NAMES, canonicalCity, regionNamed } from "./_events.js";
import { PROVINCES, distanceKm, municipalities, municipality } from "./_municipalities.js";

// What people write and Wikidata does not have.
const NICKNAMES = [["zgz", "50297"], ["bcn", "08019"], ["vlc", "46250"], ["pucela", "47186"], ["botxo", "48020"]];
const REGION_NICKNAMES = [["cyl", "CL"], ["clm", "CM"]], ISLAND_CODES = { ibz: "Ibiza", fue: "Fuerteventura" };
// A town this big, or one with events, is what a misspelt word means. A smaller one is only offered.
const BIG = 20_000;
// "Jerez" is the one of 214,000 people and not the one of 9,000. "Alcalá" could be two.
const DOMINATES = 5;

const REGIONS = { ...NAMES, CN: "Canarias", IB: "Illes Balears" };
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const add = (map, key, value) => { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(value); };

// --- The names ------------------------------------------------------------------------

// `own` has the official names and the ones this site shows; `other`, the rest.
const own = new Map(), other = new Map(), label = new Map();
for (const [name, region, city] of [...PLACES, ...MORE_PLACES]) {
  const town = city && municipality(city, region);
  if (town) { label.set(town.code, canonicalCity(city)); add(own, name, town.code); }
}
for (const [code, town] of municipalities) {
  add(own, plainWords(town.name), code);
  for (const key of dictionary.towns[code].slice(1)) add(other, key, code);
}
for (const [key, code] of NICKNAMES) add(other, key, code);
// "Ejido" and "Porriño" are how people write El Ejido and O Porriño.
const ARTICLE = /^(?:el|la|los|las|l|els|les|o|a|os|as|sa|es|ses) (?=\w{4})/;
for (const [name, codes] of [...own]) if (ARTICLE.test(name)) for (const code of codes) if (!own.has(name.replace(ARTICLE, ""))) add(other, name.replace(ARTICLE, ""), code);
const abroad = new Set(dictionary.abroad);
const people = (code) => dictionary.towns[code][0];
const nameOf = (code) => label.get(code) ?? upper(municipalities.get(code).name);

const town = (codes, name = nameOf([...codes][0])) => {
  const all = [...codes].map((code) => municipalities.get(code)), [one] = all;
  return { kind: "town", name, towns: new Set(codes), ...(all.length === 1 && { province: one.province, region: one.region }) };
};
const within = (kind, { name, towns }) => ({ kind, name, towns: new Set(towns), region: municipalities.get(towns[0]).region });
const islands = new Map(), areas = new Map(), provinces = new Map(), regions = new Map();
for (const [name, area] of Object.entries(dictionary.islands)) for (const key of [plainWords(name), ...area.names]) islands.set(key, within("island", { name, ...area }));
for (const [name, area] of Object.entries(dictionary.areas)) areas.set(plainWords(name), within("area", { name, ...area }));
for (const [name, area] of Object.entries(dictionary.areas)) for (const key of area.names) if (!areas.has(key)) areas.set(key, within("area", { name, ...area }));
for (const area of dictionary.comarcas) for (const key of [plainWords(area.name), ...area.names]) if (!areas.has(key)) areas.set(key, within("area", area));

const REGION_ISO = Object.fromEntries(Object.keys(REGIONS).map((code) => [code === "MU" ? "MC" : code, code]));
for (const name of PROVINCES) {
  const key = plainWords(name), same = Object.entries(dictionary.divisions).filter(([, keys]) => keys.includes(key));
  const [, keys] = same.find(([iso]) => !REGION_ISO[iso]) ?? same[0];
  const place = { kind: "province", name, province: name, region: [...municipalities.values()].find((t) => t.province === name).region };
  for (const k of [key, ...keys]) provinces.set(k, place);
}
for (const [iso, code] of Object.entries(REGION_ISO)) {
  const place = { kind: "region", name: REGIONS[code], region: code };
  for (const key of dictionary.divisions[iso]) if (!own.has(key) || regionNamed(key)) regions.set(key, place);
  for (const key of [code.toLowerCase(), iso.toLowerCase(), plainWords(REGIONS[code])]) regions.set(key, place);
}
for (const [name, region, city] of PLACES) if (city === null && !(provinces.has(name) && region === "PV")) regions.set(name, { kind: "region", name: REGIONS[region], region });
for (const [key, code] of REGION_NICKNAMES) regions.set(key, { kind: "region", name: REGIONS[code], region: code });

// An airport is its city, or its island on the ones that are not known by a city.
const airports = new Map(Object.entries(ISLAND_CODES).map(([iata, name]) => [iata, islands.get(plainWords(name))]));
for (const [iata, code] of Object.entries(dictionary.airports)) {
  const island = !["07040", "35016"].includes(code) && [...islands.values()].find((i) => i.towns.has(code));
  airports.set(iata, island || town([code]));
}
export const COUNTRY = { kind: "country", name: "España" };

// --- The index --------------------------------------------------------------------------

const citiesOf = (record) => (record.cities?.length ? record.cities : record.city ? [record.city] : []);
const found = new WeakMap(), known = new WeakMap(), townOf = new Map();
/** The town of a record's city, whatever language the organiser wrote it in. */
export function townNamed(city, region) {
  const id = `${city}|${region ?? ""}`;
  if (!townOf.has(id)) {
    const codes = [...(other.get(plainWords(city)) ?? [])].filter((code) => !region || municipalities.get(code).region === region);
    townOf.set(id, municipality(city, region) ?? (codes.length === 1 && !islands.has(plainWords(city)) ? municipalities.get(codes[0]) : null));
  }
  return townOf.get(id);
}
function placesOf(record) {
  if (!found.has(record)) {
    const cities = citiesOf(record), keys = cities.map(plainWords);
    const towns = cities.map((city) => townNamed(city, record.region)).filter(Boolean);
    // Some organisers name only the island, and it is kept as the venue.
    const named = [...keys, ...(cities.length ? [] : [plainWords(record.venue)])].map((key) => islands.get(key)?.name).filter(Boolean);
    found.set(record, { keys, towns, islands: towns.length ? [] : named });
  }
  return found.get(record);
}
// How many events and groups each town has, and the villages that are no municipality.
function inIndex(index) {
  if (!index) return { towns: new Map(), localities: new Map() };
  if (!known.has(index)) {
    const towns = new Map(), localities = new Map();
    for (const record of [...index.events, ...(index.communities ?? [])]) {
      const { towns: at } = placesOf(record);
      for (const { code } of at) towns.set(code, (towns.get(code) ?? 0) + 1);
      for (const city of citiesOf(record)) {
        const key = plainWords(city);
        if (key && ![own, other, islands, regions].some((names) => names.has(key))) localities.set(key, { kind: "locality", name: city, key, at: townNamed(city, record.region) });
      }
    }
    known.set(index, { towns, localities });
  }
  return known.get(index);
}

/** "Bilbao o Vitoria": both. */
const several = (places) => ({ kind: "several", name: places.map((p) => p.name).join(", "), places });

/** The municipalities of a place. */
export const townsOf = (place) => (place.places ? place.places.flatMap(townsOf) : place.kind === "locality" ? [place.at].filter(Boolean)
  : place.towns ? [...place.towns].map((code) => municipalities.get(code))
  : [...municipalities.values()].filter((t) => (place.kind === "province" ? t.province === place.province : t.region === place.region)));

/** Whether a record is in a place. */
export function isIn(place) {
  if (place.places) { const tests = place.places.map(isIn); return (r) => tests.some((test) => test(r)); }
  if (place.kind === "region") return (r) => (r.regions?.length ? r.regions : [r.region]).includes(place.region);
  if (place.kind === "locality") return (r) => placesOf(r).keys.includes(place.key);
  if (place.kind === "province") return (r) => placesOf(r).towns.some((t) => t.province === place.province) ||
    placesOf(r).islands.some((name) => municipalities.get(dictionary.islands[name].towns[0]).province === place.province);
  return (r) => placesOf(r).towns.some((t) => place.towns.has(t.code)) || (place.kind === "island" && placesOf(r).islands.includes(place.name));
}

/** Whether a town, or a village that is no municipality, is in a place. */
export const holds = (place, at, city) => (place.places ? place.places.some((p) => holds(p, at, city)) : place.kind === "locality" ? plainWords(city) === place.key : inside({ kind: "town", towns: [at.code] }, place));

/** How far a town is from a place, in km from its middle. */
function distanceFrom(place) {
  if (place.places) { const each = place.places.map(distanceFrom); return (town) => Math.min(...each.map((far) => far(town))); }
  const around = townsOf(place), mean = (key) => around.reduce((sum, t) => sum + t[key], 0) / around.length;
  const centre = { lat: mean("lat"), lon: mean("lon") };
  return (town) => (around.length ? distanceKm(centre, town) : Infinity);
}
/** The nearest towns to a place that have some of these records, and how many. */
export function nearestTo(place, records, name = "events", most = 3) {
  const far = distanceFrom(place), towns = new Map();
  for (const record of records) for (const at of new Set(placesOf(record).towns)) towns.set(at, (towns.get(at) ?? 0) + 1);
  return [...towns].map(([at, count]) => ({ city: nameOf(at.code), province: at.province, distance_km: Math.round(far(at)), [name]: count }))
    .filter((t) => Number.isFinite(t.distance_km)).sort((a, b) => a.distance_km - b.distance_km).slice(0, most);
}
/** Orders records by how near they are to a place, those with no town last. */
export function nearestFirst(place) {
  const far = distanceFrom(place), of = (record) => Math.min(...placesOf(record).towns.map(far), 1e6);
  return (a, b) => of(a) - of(b);
}

// --- What was written ----------------------------------------------------------------------

const NOWHERE = /^(?:es|esp|espana|spain|espanya|espagne|spanien|spagna|espanha|espainia|all|todas?|todo|tod[ao] espana|all spain|all of spain)$/;
// "Cerca de Bilbao" is Bilbao, whose nearest towns come with it when there is nothing.
const AROUND = /^(?:(?:en|in|por|cerca|near|close to|around|alrededores|alrededor|afueras|a las afueras|al lado|junto a|proximo a|(?:gran )?area metropolitana) (?:(?:de los|de las|de la|de|del|of|a) )?)+(?=\w)| y (?:alrededores|cercanias|area|comarca|provincia)$/g;
const KINDS = [["town", "ciudad|ciutat|cidade|city|municipio|municipi|concello|ayuntamiento|villa|centro|centre"], ["province", "provincia|province"],
  ["island", "isla|illa|island"], ["region", "comunidad autonoma|comunitat autonoma|comunidad|comunitat|region|autonomous community"], ["area", "comarca|zona"]];
// Half a name that says nothing by itself: "ciudad" is not Ciudad Real.
const KIND = new RegExp(`^(?:${KINDS.map(([, words]) => words).join("|")})$`);
// These begin many names, and are words before that.
const COMMON = /^(?:calle|casas?|torres?|puentes?|fuentes?|puerto|campo|monte|valle|villa|vila|castillo|cuevas?|santa|santo|sant|real|playa|costa|sierra|rio|hospital|nueva|nuevo)$/;
const BEFORE = KINDS.map(([kind, words]) => [kind, new RegExp(`^(?:(?:el|la|l) )?(?:${words}) (?:de |del |d |of )`)]);
const AFTER = [["town", / (?:capital|ciudad|ciutat|city|centro|centre|center|city cent(?:er|re))$/], ["province", / (?:provincia|province)$/],
  ["island", / (?:isla|illa|island)$/], ["region", / (?:region|comunidad)$/], ["", / (?:spain|espana|espanya)$/]];

/** Every place whose name this is, best first. More than one is a doubt that a province may settle. */
function named(key, field, local) {
  if (!key) return [];
  if (field === "province") return [provinces.get(key)].filter(Boolean);
  // "Madrid" and "Murcia" are cities, and in the field of the regions they are regions.
  const region = regions.get(key);
  if (field === "region" && region) return [region];
  if (islands.has(key)) return [islands.get(key)];
  if (own.has(key)) return [town(own.get(key))];
  if (local.localities.has(key)) return [local.localities.get(key)];
  const codes = [...(other.get(key) ?? [])], division = region ?? provinces.get(key);
  // "Gerona" is the city, as "Girona" is. "Álava" is the province and not the village of Alba.
  if (division && !codes.some((code) => people(code) >= BIG && (division.province ?? municipalities.get(code).province) === municipalities.get(code).province)) return [division];
  if (codes.some((code) => people(code) >= BIG) && codes.length === 1 && !COMMON.test(key)) return [town(codes)];
  if (!codes.length && airports.has(key)) return [airports.get(key)];
  if (!codes.length && areas.has(key)) return [areas.get(key)];
  if (key.length < 4 && !codes.length || KIND.test(key)) return [];
  // The first words of a longer name are that town when it is one people know. "Casa" is no Casa de Uceda: that one is offered.
  const places = short(key), [first] = places;
  const known = first && !COMMON.test(key) && (size(first) >= BIG || [...first.towns].some((code) => codes.includes(code) || local.towns.has(code)));
  return known ? places : places.map((p) => ({ ...p, half: true }));
}
const byKind = { town: (key) => (own.has(key) ? [town(own.get(key))] : [...(other.get(key) ?? [])].map((code) => town([code]))),
  province: (key) => [provinces.get(key)], region: (key) => [regions.get(key)], island: (key) => [islands.get(key)], area: (key) => [areas.get(key)] };

/** "Jerez", "San Cugat", "Talavera": the first words of a longer name. */
function short(key) {
  const codes = new Set(other.get(key));
  for (const [name, towns] of own) if (name.startsWith(key + " ")) for (const code of towns) codes.add(code);
  // The same name in another language, "San Cugat del Vallés", and not an old title, "Villanueva de San Andrés de Eibar".
  for (const [name, towns] of other) if (name.startsWith(key + " "))
    for (const code of towns) if (name.split(" ").length === plainWords(municipalities.get(code).name).split(" ").length) codes.add(code);
  return [...codes].sort((a, b) => people(b) - people(a)).map((code) => town([code]));
}

const size = (place) => (place.kind === "town" ? Math.max(...[...place.towns].map(people)) : Infinity);
const inside = (place, container) => {
  if (container.places) return container.places.some((c) => inside(place, c));
  const towns = townsOf(place);
  return towns.some((t) => (container.towns ? container.towns.has(t.code) : container.province ? t.province === container.province : t.region === container.region));
};
const only = (place, container) => (place.kind === "town" && place.towns.size > 1
  ? town([...place.towns].filter((code) => inside(town([code]), container)), place.name) : { ...place, half: false });
const heldBy = (places, container) => places.filter((p) => inside(p, container)).map((p) => only(p, container));
/** Those of a province, when some are: "Mieres, Girona". */
const narrow = (places, container) => {
  const some = container ? heldBy(places, container) : [];
  return some.length ? some : places;
};
const same = (a, b) => a.kind === b.kind && a.name === b.name && String([...(a.towns ?? [])]) === String([...(b.towns ?? [])]);

/** The one that is clearly meant, or null. */
function clear(places) {
  if (places[0]?.half) return null;
  if (places.length < 2) return places[0] ?? null;
  return size(places[0]) >= DOMINATES * size(places[1]) ? places[0] : null;
}

/** The places of one name, without what surrounds it: "ciudad de Vigo", "Madrid capital", "Mieres Asturias". */
function reads(key, field, local) {
  const exact = named(key, field, local);
  if (exact.length || field === "province" && !/ /.test(key)) return exact;
  for (const [kind, pattern] of [...BEFORE, ...AFTER]) {
    const rest = key.replace(pattern, "");
    if (rest === key || !rest) continue;
    // "Isla de La Palma" keeps its article and "comarca de la Selva" does not.
    for (const name of [rest, rest.replace(/^(?:la|el|los|las|l|the) /, "")]) {
      const places = (kind && field !== "province" ? byKind[kind](name) : named(name, field, local)).filter(Boolean);
      if (places.length) return places;
      // "Zona de Bilbao" is no comarca.
      if (kind === "area" && clear(named(name, field, local))) return named(name, field, local);
    }
  }
  const words = key.split(" ");
  for (let i = words.length - 1; i > 0; i--) {
    const container = containerNamed(words.slice(i).join(" "));
    const places = container ? heldBy(named(words.slice(0, i).join(" "), field === "region" ? "city" : field, local), container) : [];
    if (places.length) return places;
  }
  return [];
}
const containerNamed = (key) => islands.get(key) ?? regions.get(key) ?? provinces.get(key) ?? areas.get(key);

// --- Spelling mistakes ------------------------------------------------------------------------

const joined = (key) => key.replaceAll(" ", "");
// Letters that sound alike in Spanish are the usual mistake: Bilvao, Zaragosa, Mayorca.
const sound = (s) => s.replace(/ch/g, "#").replace(/h/g, "").replace(/ll/g, "y").replace(/[vw]/g, "b").replace(/qu(?=[ei])/g, "k")
  .replace(/c(?=[ei])|s/g, "z").replace(/[cq]/g, "k").replace(/g(?=[ei])/g, "j").replace(/(.)\1+/g, "$1");
/** Letters missing, extra, changed or swapped, up to `most`. */
function mistakes(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      if (row[j] < least) least = row[j];
    }
    if (least > most) return most + 1;
    [before, last] = [last, row];
  }
  return last[b.length];
}
let spellings;
const spelt = () => (spellings ??= [...new Set([own, other, islands, provinces, regions, new Map(Object.keys(dictionary.areas).map((name) => [plainWords(name)]))].flatMap((names) => [...names.keys()]))]
  .filter((key) => key.length > 3).map((key) => ({ key, word: joined(key), sound: sound(joined(key)) })));

/** What a word is closest to, the best first. Asked only when no place has that very name. */
function similar(key, field, local, most) {
  const word = joined(key), said = sound(word), close = [], places = [];
  for (const entry of spelt()) {
    if (Math.abs(entry.word.length - word.length) > most) continue;
    const off = entry.word === word ? 0 : entry.sound === said ? .5 : mistakes(word, entry.word, most);
    // The first letter is the one people get right.
    const swapped = entry.word[0] === word[1] && entry.word[1] === word[0];
    if (off <= most) close.push([off + (off >= 1 && entry.word[0] !== word[0] && !swapped ? .5 : 0), entry.key]);
  }
  for (const [cost, name] of close.sort(([a], [b]) => a - b)) {
    const place = clear(named(name, field, local));
    if (!place || places.some((p) => p.place.name === place.name)) continue;
    places.push({ cost, place, likely: size(place) >= BIG || [...(place.towns ?? [])].some((code) => local.towns.has(code)) });
  }
  return places.sort((a, b) => a.cost - b.cost || b.likely - a.likely || size(b.place) - size(a.place));
}

function corrected(key, field, local, container) {
  const length = joined(key).length;
  if (length < 4 || KIND.test(key) || COMMON.test(key)) return {};
  const all = similar(key, field, local, length < 5 ? 1 : 2).filter(({ place }) => !container || inside(place, container));
  // Four letters only by how they sound (Bigo), from five one mistake and from nine two.
  const near = all.filter(({ cost }) => cost <= (length < 5 ? .5 : length < 9 ? 1.5 : 2.5) && (length > 8 || cost < 2));
  const best = near.find((p) => p.likely);
  const rivals = near.filter((p) => p !== best && p.likely && p.cost < best?.cost + .5);
  if (best && !rivals.length) return { place: best.place };
  if (!best && near.length === 1 && length > 6) return { place: near[0].place };
  return { options: [...(best ? [best, ...rivals] : []), ...all.filter(({ cost }) => cost <= (length < 8 ? 1.5 : 2.5))].map((p) => p.place) };
}

// --- The answer ------------------------------------------------------------------------------------

const distinct = (places) => places.filter((p, i) => places.findIndex((q) => same(p, q)) === i);
const doubt = (reason, places = []) => ({ reason, options: distinct(places).slice(0, reason === "ambiguous" ? 5 : 3) });

// What separates places, and the words that do when the whole is no name: "Castilla y León" is one.
const COMMA = /[,;()|/&+]| [-–] /, AND = / (?:y|e|i|o|u|and|or|eta|edo) /;
const isAbroad = (key) => abroad.has(key) || BEFORE.some(([, pattern]) => pattern.test(key) && abroad.has(key.replace(pattern, "")));
const partsOf = (written) => written.split(COMMA).map((p) => plainWords(p).replace(/^\d{5} | \d{5}$/g, "").replace(AROUND, "")).filter((p) => p && !NOWHERE.test(p) && !/^\d+$/.test(p));

/** The place a text names: { place, corrected } or { options, reason }, with the closest names when in doubt.
 * `field` is where it was written: "city", "region" or "province". `held` is a place it should be in.
 * `exact` takes a text that is one place and nothing else, and corrects no mistakes: "python, Vigo" is not Vigo. */
export function resolve(text, { field = "city", index, held, exact = false } = {}) {
  const local = inIndex(index), written = String(text ?? "").trim().slice(0, 120), whole = plainWords(written);
  if (/^\d{5}$/.test(whole)) {
    // The tools take a municipality's code. In the box of a page five digits are a postcode, whose first two are the province.
    const one = municipalities.get(whole), postal = [...municipalities.values()].find((t) => t.code.startsWith(whole.slice(0, 2)));
    if (field === "city" ? one : postal) return { place: field === "city" ? town([whole]) : provinces.get(plainWords(postal.province)) };
    return doubt("unknown");
  }
  if (NOWHERE.test(whole)) return { place: COUNTRY };
  const iso = /^es ([a-z]{1,2})$/.exec(whole)?.[1];
  if (iso) for (const names of [regions, provinces]) for (const key of [iso, dictionary.divisions[iso.toUpperCase()]?.[0]]) if (names.has(key)) return { place: names.get(key) };
  const direct = clear(narrow(named(whole, field, local), held));
  if (direct) return { place: direct };

  const parts = partsOf(written), [head, ...rest] = parts;
  if (!parts.length) return written ? doubt("unknown") : { place: null };
  if (rest.some((part) => abroad.has(part) && !reads(part, field, local).length)) return doubt("abroad");
  // "Bilbao o Vitoria" is both, and "Mieres, Girona" is one of them in the other.
  const joined = parts.flatMap((part) => (AND.test(part) && !reads(part, field, local).length && (exact || !corrected(part, field, local).place) ? part.split(AND) : [part]));
  if (joined.length > parts.length) return exact ? doubt("unknown") : together(joined, { field, index, held });
  const container = rest.map(containerNamed).find(Boolean) ?? held;
  let places = reads(head, rest.length && field === "region" ? "city" : field, local);
  if (container) {
    const some = heldBy(places, container);
    // "Talavera, Toledo" is not the village of that very name.
    places = some.length ? some : heldBy(short(head), container).length ? heldBy(short(head), container) : places;
  }
  const others = rest.length && !(container && places.length && inside(places[0], container)) ? rest.map((part) => clear(reads(part, field, local))) : [];
  if (exact && others.includes(null) && !rest.every((part) => containerNamed(part))) return doubt("unknown");
  const place = clear(places);
  // "Alicante / Alacant" is one place and "Madrid, Barcelona" are two.
  const all = place ? distinct([place, ...others.filter(Boolean)]) : [];
  if (all.length > 1) return exact ? doubt("unknown") : { place: several(all) };
  if (place) return { place };
  if (places.length) return doubt(places.length > 1 ? "ambiguous" : "unknown", places);
  if (isAbroad(whole) || isAbroad(head)) return doubt("abroad");
  if (exact) return doubt("unknown");
  const guess = corrected(head, field, local, container);
  if (rest.length && !(guess.place && container)) {
    // "Bilvao, Vitoria": a mistake in one of two.
    const { place: both } = together(parts, { field, index });
    if (both?.places) return { place: both, corrected: true };
  }
  if (guess.place) return { place: guess.place, corrected: true };
  // "Chamberí, Madrid": what is known of it.
  for (const part of rest) { const wider = clear(reads(part, "city", local)); if (wider) return { place: wider }; }
  return doubt("unknown", guess.options ?? []);
}
/** Several places in one text. One that is not known leaves the choice to the person. */
function together(parts, how) {
  const found = parts.map((part) => resolve(part, how)), known = distinct(found.flatMap((f) => f.place ?? []));
  if (found.every((f) => f.place)) return { place: known.length > 1 ? several(known) : known[0], ...(found.some((f) => f.corrected) && { corrected: true }) };
  return doubt(known.length > 1 || found.some((f) => f.reason === "ambiguous") ? "ambiguous" : "unknown", [...known, ...found.flatMap((f) => f.options ?? [])]);
}

/** A place that a word of a longer text names in full, when the index has something there. "Bot" and "Solana" are
 * municipalities too, and with no events they stay ordinary words. */
export function mentioned(key, index) {
  const names = key.length > 3 && [islands, regions, provinces, areas].some((places) => places.has(key));
  if (!names && !(key.length > 2 && own.has(key)) && !(key.length > 4 && other.has(key)) && !NICKNAMES.some(([name]) => name === key)) return null;
  const place = clear(named(key, "city", inIndex(index)));
  return place && hasSome(place, index) ? place : null;
}
/** Whether a word that no event has can be said to be this place: "Lorca" and "Sanse" are, and "casa" is no Casa de Uceda. */
export const wellKnown = (place, text) => place.kind !== "town" || size(place) >= BIG || plainWords(place.name) === plainWords(text);
export const hasSome = (place, index) => [index.events, index.communities ?? []].some((records) => records.some(isIn(place)));

/** The name this site gives a record's city. */
export function cityShown(city, region) {
  const key = plainWords(city), at = own.has(key) || other.has(key) ? townNamed(city, region) : null;
  return at ? nameOf(at.code) : canonicalCity(city);
}
/** A place in words: "Bilbao", and "Mieres (Asturias)" for a small town or a repeated name. Written back, it is the same place. */
export function placeName(place) {
  if (place.places) return place.places.map(placeName).join(", ");
  const known = place.kind !== "town" || !place.province || plainWords(place.province) === plainWords(place.name) ||
    (size(place) >= BIG && own.get(plainWords(place.name))?.size === 1);
  return known ? place.name : `${place.name} (${place.province})`;
}
/** Bigger towns that a short name can also mean: "Talavera" is a village of Lleida. */
export const namesakes = (place) => (place.kind !== "town" ? [] : short(plainWords(place.name)).filter((p) => size(p) >= BIG && size(p) > size(place) && !same(p, place)).slice(0, 3));
export const samePlace = same;
