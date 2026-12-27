// What an event is, read from its own text: kind, topics, keywords, place,
// price and size. Shared by scripts/events.mjs, which stores these in
// data/events.json, and api/mcp.js, which filters on them. Files
// starting with _ in api/ answer no address.
import { CITIES, PLACES, REGION_NAMES, plainWords, regionsOf } from "./_classify.js";
import { TOPIC_NAMES, asidesOf, isTech, keywordsOf, mainTopics, offTopic, relevance, topicsOf } from "./_subjects.js";

export { TOPIC_NAMES, asidesOf, isTech, keywordsOf, mainTopics, offTopic, relevance, topicsOf };
export const norm = (s) => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// --- Kind ----------------------------------------------------------------------------

// First match wins, so the order is from most to least specific.
const TEDX = /\btedx[a-z0-9]*\b|\bted x\b/;
const HACKATHON = /hackath?on|hackaton|\bhack ?(day|night|week|fest)|datathon|ideathon|vibeathon|buildathon|game ?jam|\bmalagajam\b|\bctf\b|\bhack(upc|udc|eps|asturias|uc3m|on|bcn)\b/;
const TYPES = [
  ["tedx", TEDX],
  ["hackathon", HACKATHON],
  ["competition", /\bolimpiad[ae]s? (?:de )?informatic|\bfirst lego league\b|\bskill contest\b/],
  // A scientific "International Workshop on…" is a congress, and an online "Jornada" is a webinar.
  ["conference", /\b(?:international|ifac|ieee|acm)\b[^·|]*\bworkshop\b|· workshop on\b/],
  ["talk", /\bjornada online\b|\bwebinar\b/],
  ["conference", /summit|conference|congreso|congress|\bconf\b|[a-z]conf\b|[a-z]con\b(?=( europe| 20\d\d|\.tech|$))|\bcon\b(?=( 20\d\d|$))|devfest|kubecon|jornad[ae]s?|xornadas?|symposium|simposio|forum\b|foro\b|\bferia\b|demo day|\bdays?\b europe|devopsdays|saturday|bootcamp (\w+ ){0,4}20\d\d|\bexpo\b|tech show|\bfest\b|codemotion|[a-z]camp\b|spring i\/o/],
  ["workshop", /workshop|taller|bootcamp|masterclass|hands[- ]on|\bcursos?\b|\bcurs\b|\bcourse\b|training|formacion|formativa|\blab\b|office hours|open day|\bkata\b|coding dojo|codelab|study group|(?:winter|summer) school/],
  ["meetup", /\b(?:weekly|monthly|semanal|mensual)\b.*\btalks\b/],
  ["talk", /charla|\btalks?\b|ponencia|fireside|fireplace chat|\bpodcast\b|\bpanel\b|mesa redonda|coloquio|tertulia|tertulies amb|keynote|presentaci(?:on|o)\b|\bama\b|ask (?:us|me) anything|lightning/],
  ["networking", /networking|afterwork|after work|drinks|\bbeers?\b|cervezas|birras|\bcanas\b|\bsocial\b|\bpub\b|cafe|coffee|breakfast|desayuno|\bcena\b|dinner|mixer|brunch|christmas|navidad|\bxmas\b|verbena|in the park/],
  ["meetup", /meet ?up|quedada|encuentro|community|comunidad|user group|\bgdg\b/],
];
export const TYPE_NAMES = [...new Set(TYPES.map(([name]) => name)), "event"];
// What a description says of the format, for a title that says none or only "meetup".
const JUST_PEOPLE = /quedada informal|(?:relaxed|casual|friendly) (?:evening|meetup|gathering|get-?together|conversation|chat)|over (?:a )?(?:coffee|beers?|drinks)|coffee (?:or|and) (?:a )?(?:beer|chat)|informal (?:gathering|meetup)|(?:cafe|cerveza|copas|canas)[^.]{0,30} para (?:hablar|charlar|conocer)|para (?:conocerse|conocernos|conectar)|social gathering|sin (?:charlas|ponencias)|no (?:talks|presentations|slides)|meet (?:like-?minded|other (?:women|people|founders|builders))|(?:network|connect) with/;
const ONE_TALK = /^(?:charla|conferencia|debate|coloquio|masterclass|webinar|mesa redonda)\b|\b(?:una|la) (?:charla|conferencia|ponencia|mesa redonda|presentacion)\b|\b(?:this is a|join us for a) (?:talk|presentation|discussion)\b|\bin this (?:talk|webinar|episode)\b/;
const HANDS_ON = /\btaller practico\b|\bun taller\b|\bhands-on\b|\b(?:in this|online|practical) workshop\b|\bintensive\b[^.]{0,30}\bcourse\b|\baprende a (?:construir|crear|usar|montar|programar)\b/;
// "TLP Tenerife 2027": a name and its year, and nothing else, is an edition of something yearly.
const EDITION = /^[^:|?¿,]{3,45} 20[2-9]\d$/;

/** The kind of an event: what its title says, then its source, then its description. */
export function typeOf(title, fallback = "event", description = "") {
  // A hackathon directory knows the format even if the title says "Workshop".
  if (fallback === "hackathon" || fallback === "tedx" || fallback === "competition") return fallback;
  const t = norm(title), said = TYPES.find(([, re]) => re.test(t))?.[0];
  const text = norm(description);
  if (said === "meetup") return fallback === "conference" ? fallback : JUST_PEOPLE.test(text) && !ONE_TALK.test(text) ? "networking" : said;
  if (said) return said;
  if (fallback !== "event" && fallback !== "meetup") return fallback;
  if (EDITION.test(t)) return "conference";
  if (HANDS_ON.test(text)) return "workshop";
  if (ONE_TALK.test(text)) return "talk";
  return fallback === "event" && /\?/.test(t) ? "talk" : fallback;
}

/** A Luma rich-text document as plain text. */
export function mirrorText(node) {
  if (!node || typeof node !== "object") return "";
  const inner = (node.content ?? []).map(mirrorText).join("");
  return node.type === "text" ? node.text ?? "" : /paragraph|heading|list_item|bullet_list/.test(node.type ?? "") ? `${inner}\n` : inner;
}

// --- Places --------------------------------------------------------------------------

/** Region name as shown: the first of _classify.js REGION_NAMES. */
export const REGIONS = Object.fromEntries(Object.entries(REGION_NAMES).map(([code, names]) => [code, names.split(",")[0].trim()]));
// Towns events happen in that _classify.js, written for job postings, does not list.
const MORE_CITIES = {
  MD: "Madrid, Móstoles, Leganés, Alcalá de Henares, Boadilla del Monte, Villaviciosa de Odón, Fuenlabrada, Aranjuez, Collado Villalba, Las Rozas/Las Rozas de Madrid",
  AR: "Villanueva de Gállego",
  CT: "Igualada, Mataró, L'Hospitalet de Llobregat/Hospitalet, Badalona, Reus, Cerdanyola del Vallès/Cerdanyola, Manresa, Vic, Granollers, Caldes de Malavella, Castelldefels, Vilanova i la Geltrú, Vila-seca, Sant Boi de Llobregat, Sitges",
  VC: "Catarroja, Paterna, Gandia, Sant Vicent del Raspeig, Castelló de la Plana/Castellón de la Plana, Benidorm, Alcoi/Alcoy, San Vicente del Raspeig",
  AN: "Fuengirola, Benalmádena, Torremolinos, Jerez de la Frontera, Estepona, Algeciras, Dos Hermanas, Viator",
  AS: "Avilés, Asturias, Langreo, Mieres", CN: "La Laguna/San Cristóbal de La Laguna, La Orotava", MU: "Murcia",
  PV: "Barakaldo, Urduliz, Mondragón/Arrasate", IB: "Maó/Mahón", CL: "Ponferrada", CM: "Talavera de la Reina", GA: "Ferrol", RI: "La Rioja", NC: "Tudela", CB: "Torrelavega",
};
const split = (text, sep) => String(text ?? "").split(sep).map((x) => x.trim()).filter(Boolean);
const EXTRA = Object.entries(MORE_CITIES).flatMap(([code, list]) => split(list, ",").flatMap((group) =>
  split(group, "/").map((name) => [plainWords(name), code, split(group, "/")[0]])));
const codes = Object.keys(REGIONS).map((code) => [code.toLowerCase(), code]);
const BY_NAME = new Map([...codes, ...[...PLACES, ...EXTRA].map(([name, code]) => [name, code])]);
const REGION_ONLY = new Map([...codes, ...PLACES.filter(([, , city]) => city === null).map(([name, code]) => [name, code])]);
const inText = (text) => {
  const where = ` ${plainWords(text)} `;
  return EXTRA.find(([name]) => where.includes(` ${name} `))?.[1] ?? regionsOf(text)[0] ?? null;
};

/** Region code of a city, a region name or a code, the first that is known. */
export function regionOf(...places) {
  for (const place of places) {
    const code = BY_NAME.get(plainWords(String(place ?? "").replace(/,.*$/, "")));
    if (code) return code;
  }
  return null;
}
/** Region of the first Spanish place a free text names. */
export const regionIn = (text) => (text ? inText(text) : null);
/** Region code of a region's own name or code ("Andalucía", "AN", "Madrid"); null for a city. */
export const regionNamed = (place) => REGION_ONLY.get(plainWords(place)) ?? null;
/** The same list as PLACES in _classify.js: [words, region code, city]. */
export const MORE_PLACES = EXTRA;
export const mentionsSpain = (text) => /\b(spain|espana)\b/.test(norm(text)) || inText(text) !== null;
export { CITIES };

// --- Time ----------------------------------------------------------------------------

const MADRID_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });
/** The day in Spain of an ISO date or date-time. */
export const dayOf = (iso) => (!iso ? null : /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : MADRID_DAY.format(new Date(iso)));

/** "2027-05-12T09:00" on a time zone's clock as an ISO date-time with its offset. */
export function localIso(local, timeZone = "Europe/Madrid") {
  if (!local) return null;
  if (/(Z|[+-]\d{2}:\d{2})$/.test(local) || !local.includes("T")) return local;
  const full = local.length === 16 ? `${local}:00` : local;
  const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${full}Z`)).find((p) => p.type === "timeZoneName").value;
  return full + (zone.match(/[+-]\d{2}:\d{2}/)?.[0] ?? "+00:00");
}

/** An instant on the clock of a zone: "2027-01-14T18:30:00Z" is "2027-01-14T19:30:00+01:00" in Madrid. */
export function clockIn(iso, timeZone = "Europe/Madrid") {
  if (!iso?.includes("T")) return iso;
  const part = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "longOffset" }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}${part.timeZoneName.slice(3) || "+00:00"}`;
}

// --- Price and size ------------------------------------------------------------------

/** The first price a text states, "5 €", "Desde 30 € + IVA", "11,32 €": [amount, currency] or null. */
export function priceIn(text) {
  const m = String(text ?? "").match(/(€|\$|£)\s*(\d{1,5}(?:[.,]\d{1,2})?)|(\d{1,5}(?:[.,]\d{1,2})?)\s*(€|eur\b|euros?\b|\$|usd\b|£|gbp\b)/i);
  if (!m) return null;
  const sign = m[1] ?? m[4], amount = m[2] ?? m[3];
  return [Number(amount.replace(",", ".")), /€|eur/i.test(sign) ? "EUR" : /\$|usd/i.test(sign) ? "USD" : "GBP"];
}

export const SIZES = ["small", "medium", "large", "xl", "massive"];
const SIZE_FROM = [0, 50, 200, 1000, 10000];
/** small under 50 people, medium under 200, large under 1,000, xl under 10,000, massive beyond. */
export const sizeOf = (people) => (people == null ? null : SIZES[SIZE_FROM.findLastIndex((from) => people >= from)]);

// Events whose scale is public knowledge and that no source gives a head count
// for: the order of magnitude of past editions, never a figure.
const KNOWN_SCALE = [
  [/\bmwc\b|mobile world congress|\b4yfn\b|integrated systems europe|\bise 20\d\d|smart city expo|^kubecon|tech show madrid|south summit/, "massive"],
  [/codemotion madrid|t3chfest|commit conf|pycon ?es|spring i\/o|openexpo|talent land|digital enterprise show|valencia digital summit|aws summit|google cloud summit|big data spain|lambda world|jbcnconf|sonar\+d/, "xl"],
];
export const knownScale = (title) => KNOWN_SCALE.find(([re]) => re.test(norm(title)))?.[1] ?? null;

// Keep the same city labels for ingestion, directory listings and MCP
// filters. PLACES and EXTRA already group spelling and language variants.
const CITY_NAMES = new Map([...PLACES, ...EXTRA].filter(([, , city]) => city).map(([name, , city]) => [name, city]));
for (const [variant, city] of [
  ["Bilbo", "Bilbao"], ["San Vicente del Raspeig", "Sant Vicent del Raspeig"], ["Jerez", "Jerez de la Frontera"],
  ["Castelló de la Plana", "Castellón"], ["Castellón de la Plana", "Castellón"],
]) CITY_NAMES.set(plainWords(variant), city);

/** Keep unfamiliar towns as written by the organiser. */
export function canonicalCity(place) {
  const city = typeof place === "string" ? place.trim().replace(/\s+/g, " ") : "";
  return city ? CITY_NAMES.get(plainWords(city)) ?? city : null;
}

/** Free-text announcements and street addresses sometimes omit the city field.
 * Only infer a city when the text names exactly one, counting aliases once. */
export function cityIn(text) {
  const where = " " + plainWords(text).replace(/\b(castilla y leon|la palma|la rioja|asturias)\b/g, "") + " ";
  const found = new Set();
  for (const [name, city] of CITY_NAMES) {
    if (name.length >= 4 && where.includes(" " + name + " ")) found.add(city);
  }
  return found.size === 1 ? [...found][0] : null;
}
