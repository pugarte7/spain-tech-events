// What the text of an event says beyond its subject: language, level, price,
// hours, last day to sign up, places, food, certificate, what to bring. Only
// what is written counts. Every value keeps the words it was read from in
// `evidence`, so that anyone can check it, and a doubt leaves the field empty.
// Files starting with _ in api/ answer no address.

const L = "\\p{L}";
const re = (source, flags = "iu") => new RegExp(source, flags);
const word = (source) => `(?<![${L}\\d])(?:${source})(?![${L}\\d])`;
const quote = (text, from, to) => {
  const cut = text.slice(from, to).replace(/\s+/g, " ").trim();
  return cut.length > 120 ? `${cut.slice(0, 119)}…` : cut;
};
/** The first match of any pattern, with the words it was read from. */
function find(text, patterns, unless) {
  for (const pattern of [patterns].flat()) {
    for (const m of text.matchAll(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`))) {
      if (unless?.test(text.slice(Math.max(0, m.index - 45), m.index))) continue;
      return { m, said: quote(text, m.index, m.index + m[0].length) };
    }
  }
  return null;
}

// --- Clean text ----------------------------------------------------------------------

// Sentences a calendar puts around a description, in the pages we read.
const CHROME = [
  /(?:«|<<|←)?\s*(?:Ver )?Todos los eventos/gi, /No se encontraron fechas para este evento\.?/gi, /Este evento ha pasado\.?/gi,
  /(?:\+\s*)?(?:Añadir|Afegir|Agregar|Add) (?:al|a|to) (?:mi |my |el )?(?:calendario|calendari|calendar|Google Calendar|iCalendar)(?: de)?(?: Google| Outlook| iCal)?/gi,
  /Pasar al contenido principal|Skip to (?:main )?content|Saltar al contenido|Omitir navegación/gi,
  /(?:Leer|Llegir|Ver|Read) (?:más|més|more)\s*(?:»|→|>|…)?\s*$/gi, /Fecha\s+Horario\s+Lugar(?:\s+Calendar iCalendar Outlook 365(?: Outlook Live)?)?|Calendar iCalendar Outlook 365 Outlook Live/g, /FORMULARIO DE INSCRIPCI[OÓ]N|¡?INSCR[IÍ]BETE AQU[IÍ]!?/g,
  /\[\/?[a-z]+_[a-z_]+(?:\s[^\]]*)?\]/g, // the shortcodes of a page builder: [et_pb_section fb_built="1"]
  /(?:^|\s)(?:Agenda\s+)?Hosted By\b.*$/g, // a calendar's block about the hosts, which closes the text
  /(?:^|\s)-? ?Date: 20\d\d-\d\d-\d\d\b.*$/g, // a directory's own fields
  /\bCompart(?:ir|e|eix)(?: en| a)?:?(?: (?:Facebook|Twitter|X|LinkedIn|WhatsApp|Telegram|Email|Correo))+/gi,
];
// Entities a page wrote twice, or cut in half: what textOf leaves behind.
const ACCENTS = { acute: "\u0301", grave: "\u0300", tilde: "\u0303", uml: "\u0308", cedil: "\u0327", circ: "\u0302" };
const SIGNS = { nbsp: " ", amp: "&", quot: '"', iexcl: "¡", iquest: "¿", laquo: "«", raquo: "»", hellip: "…", bull: "•", middot: "·", euro: "€", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", ndash: "–", mdash: "—", times: "×", deg: "°", ordm: "º", ordf: "ª", reg: "®", trade: "™", copy: "©" };
const entities = (text) => text.replace(/&([a-z])(acute|grave|tilde|uml|cedil|circ);/gi, (_, letter, mark) => (letter + ACCENTS[mark.toLowerCase()]).normalize("NFC"))
  .replace(/&([a-z]+);/gi, (whole, name) => SIGNS[name.toLowerCase()] ?? whole);
/** A description without Markdown marks, bare links or the page around it; "" when nothing is left. */
export function cleanText(value, title = "") {
  let text = entities(String(value ?? "")).replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\][]*)\]\((?:https?:|mailto:|\/)[^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ").replace(/\\([\\`*_{}[\]()#+.!~>-])/g, "$1")
    .replace(/\*{1,3}|~~|`{1,3}|(?<![\p{L}\d])_{1,3}(?=\S)|(?<=\S)_{1,3}(?![\p{L}\d])/gu, "").replace(/(^|\s)#{1,6}\s+/g, "$1").replace(/(^|\s)(?:-{3,}|={3,}|_{3,})(?=\s|$)/g, "$1");
  for (const pattern of CHROME) text = text.replace(pattern, " ");
  text = text.replace(/^[\s.·|]*(?:Descripci[oó]n|Descripció|Description)\s*:?\s+(?=\p{Lu})/u, "").replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+([,.;:!?])(?=\s|$)/g, "$1").replace(/\s+/g, " ").replace(/^[\s·|,.;:»>–—-]+/, "").trim();
  const bare = (s) => String(s ?? "").normalize("NFKD").replace(/[^\p{L}\d]/gu, "").toLowerCase();
  return !bare(text) || bare(text) === bare(title) ? "" : text;
}

// --- Language ------------------------------------------------------------------------

const TONGUES = { es: "castellano|español|espanol|castellà|castelán|spanish|gaztelania", en: "ingl[eé]s|english|anglès|ingelesa?z?",
  ca: "catal[aá]n?|català|valencian[oa]?|valencià|catalan", gl: "gallego|galego|galician", eu: "euskera|euskara|vasco|basque|basc",
  fr: "franc[eé]s|french|francès", pt: "portugu[eé]s|portuguese", de: "alem[aá]n|german", it: "italian[oa]?" };
export const LANGUAGES = Object.keys(TONGUES);
export const LEVELS = ["beginner", "intermediate", "advanced", "all"];
/** The code of a language by its code or by its name in any of the languages here; null for anything else. */
export const languageNamed = (value) => {
  const name = String(value ?? "").trim().toLowerCase();
  return LANGUAGES.includes(name) ? name : LANGUAGES.find((code) => new RegExp(`^(?:${TONGUES[code]})$`, "iu").test(name)) ?? null;
};
const ANY = Object.values(TONGUES).join("|");
const STATED = [
  re(word(`(?:en|in) (?:el |the )?(?:${ANY})(?:(?:\\s*[,/]\\s*|\\s+(?:y|e|i|and|o|or|eta)\\s+)(?:en |in )?(?:${ANY}))*`)),
  re(word(`(?:${ANY})[- ](?:speaking|spoken|edition|friendly)`)),
  re(word(`(?:idiomas?|lenguas?|llengua|languages?)(?: de (?:impartición|la charla|la sesión|la formación))?\\s*:?\\s+(?:es |is |will be )?(?:${ANY})(?:\\s*(?:,|/|y|e|i|and)\\s*(?:${ANY}))*`)),
];
// "Exam in English", "slides in English", "English subtitles": not what is spoken.
const NOT_SPOKEN = /(?:ex[aà]men(?:es)?|exam|material(?:es|s)?|documentaci[oó]n|slides?|diapositivas|subt[ií]tulos|libro|book|traducci[oó]n\s+(?:\p{L}+\s+)?(?:al?|to)?|disponibles?|available|nivel|level|largest)[^.;·]{0,40}$/iu;

// Everyday words that tell one language from its neighbours.
const COMMON = {
  es: "el los las del una para con por que como más también desde sobre este esta y o en de la un se su tu qué cómo nuestro donde hasta es al",
  en: "the and of to for with you your we our is are this that from how what will be on at in an as or by it join",
  ca: "els les amb per una i què com més també des aquest aquesta sobre dels als al del en de la un es és seva teva nostra on fins formació",
  gl: "os as unha para con por que como máis tamén dende sobre este esta e ou en da do das dos na no un ao coa polo a o é",
  eu: "eta da du bat dira izango duen hau hori ere baina gure zure egin bidez buruz nola zer dute den",
};
const COMMON_SETS = Object.fromEntries(Object.entries(COMMON).map(([code, list]) => [code, new Set(list.split(" "))]));
/** The language a text is written in, or null when it is short or mixed. */
export function writtenIn(text) {
  const tokens = String(text ?? "").toLowerCase().match(/[\p{L}·']+/gu) ?? [];
  if (tokens.length < 4) return null;
  const score = Object.fromEntries(Object.entries(COMMON_SETS).map(([code, set]) => [code, tokens.filter((t) => set.has(t)).length]));
  // Spelling that only one of them has.
  const count = (pattern) => (String(text).match(pattern) ?? []).length;
  score.es += count(/ñ|¿|¡|ción\b/giu); score.ca += 2 * count(/l·l|\bl['’]|\bd['’]|ció\b|\bamb\b/giu);
  score.gl += 2 * count(/\bx[ao]rnadas?\b|ción\b(?=.*\bunha\b)|\bunha\b|\bdos? teu\b|intelixencia/giu); score.eu += 2 * count(/\btz|tz\b|ak\b|zen\b|adimen/giu);
  const [[best, most], [, next]] = Object.entries(score).sort(([, a], [, b]) => b - a);
  return most >= 2 && most >= next * 1.3 && most / tokens.length >= 0.12 ? best : null;
}

function languages(title, text) {
  const said = find(text, STATED, NOT_SPOKEN);
  if (said) {
    const codes = LANGUAGES.filter((code) => re(word(TONGUES[code])).test(said.m[0]));
    if (codes.length) return { languages: codes, language_basis: "stated", evidence: { languages: said.said } };
  }
  const body = text.slice(title.length);
  const code = (body.length > 60 && writtenIn(body)) || writtenIn(text);
  return code ? { languages: [code], language_basis: "text" } : {};
}

// --- Dates and numbers in words ------------------------------------------------------

const MONTHS = ["ene|gen|xan|jan", "feb", "mar", "abr|apr", "may|mai", "jun|xuñ", "jul|xul", "ago|aug|ag", "sep|set", "oct|out", "nov", "dic|des|dec"];
const MONTH = "ene|gen|xan|jan|feb|mar|abr|apr|may|mai|jun|xuñ|jul|xul|ago|aug|sep|set|oct|out|nov|dic|des|dec";
const DAY = `(?:(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d)|(\\d{1,2})(?:st|nd|rd|th|º)?(?:\\s+(?:de |d['’]|of )?|\\s*)(${MONTH})\\p{L}*\\.?(?:,?\\s+(?:de |del )?(20\\d\\d))?|(${MONTH})\\p{L}*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?)`;
const GROUPS = 9;
/** A day as DAY's groups give it; with no year, the last one that is not after `limit`. */
function dayFrom(groups, limit) {
  const [d1, m1, y1, d2, m2, y2, m3, d3, y3] = groups;
  const day = Number(d1 ?? d2 ?? d3), name = (m2 ?? m3)?.toLowerCase();
  const month = m1 ? Number(m1) : MONTHS.findIndex((list) => list.split("|").includes(name)) + 1;
  if (!month || month > 12 || !day) return null;
  const at = (year) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const given = y1 ?? y2 ?? y3, last = Number(limit.slice(0, 4));
  const iso = given ? at(given) : at(last) <= limit ? at(last) : at(last - 1);
  return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : null;
}
const amount = (s) => Number(/^\d{1,3}\.\d{3}$/.test(s) ? s.replace(".", "") : s.replace(",", "."));

// --- Each datum ----------------------------------------------------------------------

const N = "(\\d{1,3}(?:\\.\\d{3})?(?:,\\d{1,2})?|\\d{1,5}(?:[.,]\\d{1,2})?)";
const COIN = "(€|euros?|eur|\\$|usd|£|gbp)";
const PRICE = [
  re(`(?:precio|preu|prezo|matr[ií]cula|entradas?|tarifa|cuota|coste|cost|price|tickets?|fee|inscripci[oó]n|inscripció)(?:\\s+(?:de|del|la|el|general|reducida|is|for|matr[ií]cula|inscripci[oó]n|curso|a|desde|from))*\\s*:?\\s*(?:desde |from |a )?${N}\\s*${COIN}(?![${L}])`),
  re(`(?:precio|price|tickets?|entradas?|cost|fee)[^.€$£\\d]{0,24}(€|\\$|£)\\s?${N}`),
  re(`(?<![\\d.,])${N}\\s*${COIN}\\s+(?:para (?:asociad|soci|estudiant|desemplead|no )|por persona|per person|general|público)`),
];
const PRIZE = /premi\p{L}*|priz\p{L}*|bolsa|financi\p{L}*|inversi[oó]n|subvenci[oó]n|ayudas?/iu;
const FREE = [
  re(word("(?:evento|jornada|encuentro|meetup|webinar|programa|taller|curso|acceso|entrada|inscripci[oó]n|asistencia|matr[ií]cula|sesi[oó]n|charla|formaci[oó]n|actividad|entrada|participaci[oó]n|esdeveniment|inscripció|formació|accés|activitat)(?:\\s+(?:online|presencial|abierto|abierta|totalmente|completamente|100 ?%|es|de|asistencia|y|la|será|en|luma)){0,4}:?\\s+(?:gratis|gratuit[oa]s?|gratuït[a]?|libre y gratuit[oa])(?!\\s+(?:que|de c[oó]digo|per a|para (?:crear|dise)))")),
  re(word("free (?:entry|admission|entrance|to attend|registration|workshop|webinar|meetup|event|events|session|training|course|community event|of charge|and open|tickets?)")),
  re(word("(?:attendance|entry|admission|registration|event|participation) (?:is|are) (?:completely |totally |100% )?free")),
  re("(?:^|[.·|!]\\s+|·\\s*)(?:gratis|gratuit[oa]|free)(?=\\s*(?:[.,·|]|y (?:presencial|online|abiert)|con (?:inscripci|registro|reserva)|para )|\\s*$)"),
];

const LEVEL_WORDS = [["beginner", "b[aá]sico|bàsic|inicial|iniciaci[oó]n|beginner|basic|principiante|bajo|baixo"], ["intermediate", "medio|intermedio|mitjà|intermediate"], ["advanced", "avanzado|avançat|advanced|alto|experto"]];
const LEVEL_LABEL = re(`(?:nivel|nivell|level|dificultad)\\s*:?\\s*(${LEVEL_WORDS.map(([, w]) => w).join("|")})(?![${L}])`);
const ALL_LEVELS = re(word("(?:para )?tod[oa]s los niveles|cualquier nivel|all (?:skill |experience )?levels|tots els nivells|no (?:prior |previous )?(?:coding |technical |programming )?(?:experience|knowledge) (?:is )?(?:needed|required|necessary)|no (?:hace falta|es necesario|se necesita|se requiere)n? (?:saber|tener|experiencia|conocimientos)[^.;,]{0,40}|sin (?:necesidad de )?(?:conocimientos|experiencia) previ[oa]s?"));
const TITLE_BEGINNER = re(word("iniciaci[oó]n|iniciació|introducci[oó]n (?:a|al|en|de)|introducció (?:a|al)|introduction to|intro to|para principiantes|for beginners|principiantes|desde cero|des de zero|from scratch|b[aá]sico|b[aá]sica|bàsic|primeros pasos|getting started"));
const TITLE_ADVANCED = re(word("avanzad[oa]|avançat|avançada|nivel avanzado"));

const NUMBERED = re("(?<![\\p{L}])(?:nivel|nivell|level)\\s+([123])(?!\\d)");

const HOURS = [
  re(`(?:duraci[oó]n|durada|duration|n[uú]mero de horas|horas totales|horas lectivas|total de horas)\\s*:?\\s*${N}\\s*(?:h(?:oras|ores|ours|rs)?\\b)?`),
  re(`(?:curso|formaci[oó]n?|formació|curs|hackath?on|taller|programa|bootcamp|jam|curs pràctic|sesi[oó]n)(?:\\s+[${L}]+){0,2}\\s+(?:de|of)\\s+${N}\\s*(?:horas|hores|hours)`),
  re(`(?::|,|\\.)\\s+${N}\\s+(?:horas|hores|hours)\\s+(?:para|per|to|lectivas|lectives)`),
  re(`(?<![\\d:.,–-])${N}[ -]hours?\\s+(?:of|course|hackathon|workshop|training|bootcamp|jam)`),
];

const SIGN_UP = "(?:inscripci[oó]n(?:es)?|inscripcions?|matr[ií]cula(?:ci[oó]n)?|registro|solicitud(?:es)?|formulario|candidaturas?|plazo[^.;]{0,30}|registration|sign[- ]?ups?|applications?|apply|register)";
const UNTIL = [
  re(`${SIGN_UP}[^.;\\d]{0,30}\\s(?:hasta|fins|ata|until|by|before|closes?(?: on)?|cierra)\\s+(?:el |al |the |d[ií]a )*${DAY}`),
  re(`(?:fecha l[ií]mite|fecha fin|data l[ií]mit|(?:registration|sign[- ]?up|application) deadline|deadline(?= (?:for|to) (?:regist|apply))|[uú]ltimo d[ií]a)(?: (?:de|para|for|to)(?: la)? (?:inscripci[oó]n|inscribirse|matr[ií]cula|registro|registration|register|apply))?\\s*:?\\s*(?:el )?${DAY}`),
];

const PLACES = [
  re(`(?:n[uú]mero de plazas|plazas(?: totales)?|aforo(?: (?:m[aá]ximo|limitado|total))?|places|capacity|cupo)(?: (?:a|de|to|of))?\\s*:?\\s+${N}(?!\\s*(?:€|%|[/:]))(?:\\s+(?:personas|people|plazas|persones))?`),
  re(`(?<![\\d.,/:])${N}\\s+(?:plazas|places|seats|spots)(?!\\s+(?:limita|limited|libres|disponibles|lliures|left|remaining|available))`),
  re(`(?:limited to|limitad[oa]s? a|m[aá]ximo(?: de)?|max(?:imum)?(?: of)?)\\s+${N}\\s+(?:personas|people|asistentes|attendees|participantes|participants|plazas|places|seats)`),
];

const STREAM = [
  re(word("(?:formato|evento|modalidad|sesi[oó]n|jornada|encuentro) h[ií]brid[oa]|hybrid (?:event|format|session|meetup|conference)|presencial (?:y|u|o|i|e) (?:online|virtual|en streaming|en l[ií]nea)|online (?:y|u|o|i) presencial|in[- ]person (?:and|or|&) online")),
  re(word("(?:en|por|vía|via|live|with|con|también en) (?:directo por )?streaming|live ?stream(?:ed|ing)?|se retransmitir[aá]|retransmisi[oó]n en directo|conexi[oó]n online|online en directo|en directo online")),
];

const FOOD = re(word("(?:con |hay |habr[aá] |incluye |including |with |free |provide(?:d)? |ofrecemos |tendremos )(?:[\\p{L}]+,? ){0,3}?(?:comidas?|cenas?|pizzas?|c[oó]ctel|catering|snacks?|refreshments|food|merienda|picoteo|bebidas?|pica-pica|canap[eé]s|lunch|refrigerio)|comidas? (?:y bebidas? )?incluidas?|coffee[- ]break|(?:food|snacks|pizza|drinks|dinner|lunch|refreshments)(?: (?:and|&) (?:food|drinks|beers?|snacks|refreshments))? (?:is|are|will be)? ?(?:fully )?(?:provided|included|sponsored|on us)|(?:pizza|snacks|comida|food|cervezas?|beers?) (?:y|and|&|e|i) (?:pizzas?|snacks|cervezas?|beers?|bebidas?|drinks|networking)|coffee and snacks|bebida, comida ligera"));

const CERTIFICATE = [
  re(word("certificados? (?:de |oficial(?:es)? de )?(?:asistencia|aprovechamiento|participaci[oó]n|finalizaci[oó]n|superaci[oó]n)|certificate of (?:attendance|completion|participation|achievement)|diploma (?:acreditativo|de [\\p{L}]+)|certificat d['’](?:assistència|aprofitament)")),
  re(word("(?:se entregar[aá]|recibir[aá]s?|obtendr[aá]s?|obt[eé]n|incluye|con|receive|get|earn|with)(?: (?:un|tu|el|a|your|an|the))? (?:certificados?|certificate|diploma|certificaci[oó]n oficial)")),
  re("certificaci[oó]n\\s*:?\\s+s[ií](?![\\p{L}])"),
];

const NEEDS = re("[^.;:!?·|\\n]*?(?<![\\p{L}])(?:hay que (?:llevar|traer)|(?:trae|lleva|llevas|traed|porta|se lleva)(?: contigo)? (?:tu|el|vuestro|un|teu|el teu)? ?(?:port[aá]til|ordenador)|piden port[aá]til|port[aá]til (?:obligatorio|necesario)|bring (?:your|a) (?:own )?(?:laptop|computer|device)|laptops? (?:is |are )?(?:required|needed)|se requieren? (?:conocimientos|experiencia|port[aá]til|nivel)|(?<!(?:proporcionar[aá]|ofrecer?[aá]?|adquirir(?:[aá]n?)?|aporta(?:r[aá])?|dar[aá]|necesidad de|sin) )conocimientos (?:previos|b[aá]sicos) (?:de|en)|se recomiendan? (?:tener )?conocimientos|(?:pre)?requisitos? (?:previos? )?:|prerequisites?:|you(?:'|’)?ll need|necesitar[aá]s)[^.;!?·|\\n]{0,110}");

const AGES = [
  [re(`(?:de|entre|from|ages?|edad(?:es)?:?)\\s+(\\d{1,2})\\s*(?:a|y|to|-|–|and|i)\\s*(\\d{1,2})\\s*(?:años|anos|anys|years|urte)`), (m) => [Number(m[1]), Number(m[2])]],
  [re("(?:mayor(?:es)? de|desde(?: los)?|a partir de(?: los)?|m[ií]nimo|majors? de|over|aged?|from)\\s+(\\d{1,2})(?=\\s*(?:años|anos|anys|years|\\+|[.,;)]|$|y |con ))"), (m) => [Number(m[1]), null]],
  [re("(?<![\\d+])\\+\\s?(1[4-8])\\s*(?:años|anys|years)|(?<!\\d)(1[4-8])\\+?\\s*(?:years (?:old )?(?:and|or) (?:over|older)|años (?:o m[aá]s|cumplidos)|only)"), (m) => [Number(m[1] ?? m[2]), null]],
];

/**
 * Everything an event's title and full text state, each with its evidence.
 * `date` is the first day; a last day to sign up is never after `end`.
 */
export function detailsOf({ title = "", description = "", date, end = null, online = false, training = false } = {}) {
  const text = [title, description].filter(Boolean).join(" · ").replace(/\s+/g, " ");
  const out = {}, evidence = {};
  const set = (name, value, said) => { if (value != null && !(name in out)) { out[name] = value; evidence[name] = said; } };

  const { evidence: spoken, ...tongue } = languages(title, text);
  Object.assign(out, tongue); Object.assign(evidence, spoken);

  const labelled = find(text, LEVEL_LABEL), all = find(text, ALL_LEVELS);
  // "Alcanzar un nivel alto" is a promise, "Nivel: alto" a level.
  if (labelled && (labelled.m[0].includes(":") || !/^(?:alto|bajo|baixo)$/i.test(labelled.m[1]))) set("level", LEVEL_WORDS.find(([, w]) => re(`^(?:${w})$`).test(labelled.m[1]))?.[0], labelled.said);
  if (all) set("level", "all", all.said);
  const first = find(title, TITLE_BEGINNER), far = training ? find(title, TITLE_ADVANCED) : null;
  if (first) set("level", "beginner", first.said);
  if (far) set("level", "advanced", far.said);

  const numbered = find(title, NUMBERED);
  if (numbered) set("level", ["beginner", "intermediate", "advanced"][Number(numbered.m[1]) - 1], numbered.said);

  const price = find(text, PRICE, PRIZE), free = find(text, FREE);
  if (price) {
    const [a, b] = price.m.slice(1), sign = /\d/.test(a) ? b : a, value = amount(/\d/.test(a) ? a : b);
    if (value > 0 && value < 20_000) {
      set("price_min", value, price.said);
      out.currency = /€|eur/i.test(sign) ? "EUR" : /\$|usd/i.test(sign) ? "USD" : "GBP";
      out.free = false;
    }
  } else if (free) set("free", true, free.said);

  const hours = find(text, HOURS);
  if (hours && amount(hours.m[1]) > 0 && amount(hours.m[1]) <= 1500) set("duration_hours", amount(hours.m[1]), hours.said);

  // A bare "deadline" is as often the one for papers.
  const until = date && find(text, UNTIL), last = end?.slice(0, 10) ?? date;
  if (until) {
    const day = dayFrom(until.m.slice(1, 1 + GROUPS), last);
    if (day && day <= last && Date.parse(date) - Date.parse(day) < 300 * 864e5) set("signup_until", day, until.said);
  }

  const places = find(text, PLACES, /(?:m[aá]s de|more than|over|primer[oa]s|quedan|left)\s*$/iu);
  if (places && Number.isInteger(amount(places.m[1])) && amount(places.m[1]) >= 3) set("capacity", amount(places.m[1]), places.said);

  const stream = !online && find(text, STREAM);
  if (stream) set("streaming", true, stream.said);
  const food = !online && find(text, FOOD);
  if (food) set("food", true, food.said);
  const certificate = find(text, CERTIFICATE);
  if (certificate) set("certificate", true, certificate.said);
  const needs = find(text, NEEDS);
  if (needs) set("requirements", needs.said.replace(/^[\s,–—-]+/, ""), needs.said);
  for (const [pattern, read] of AGES) {
    const age = !("min_age" in out) && find(text, pattern);
    if (!age) continue;
    const [min, max] = read(age.m);
    if (min < 4 || min > 25 || (max && (max <= min || max > 35))) continue;
    set("min_age", min, age.said);
    if (max) out.max_age = max;
  }
  return Object.keys(evidence).length ? { ...out, evidence } : out;
}

const TEXT_FIELDS = ["languages", "language_basis", "level", "duration_hours", "signup_until", "streaming", "food", "certificate", "requirements", "min_age", "max_age"];
/** Fields an event can take from another text of the same event, with their evidence. */
export const DETAIL_FIELDS = [...TEXT_FIELDS, "capacity", "free", "price_min", "currency"];

/**
 * Puts what a text says into an event, only where the event has nothing. What a
 * source gives as data wins, and a free event takes no price from a text.
 */
export function addDetails(event, details) {
  const evidence = {}, take = (field) => {
    if (details[field] == null || event[field] != null) return;
    event[field] = details[field];
    if (details.evidence?.[field]) evidence[field] = details.evidence[field];
  };
  // "In English" beats the language its description is written in.
  if (details.language_basis === "stated" && event.language_basis === "text") delete event.languages, delete event.language_basis;
  if (event.languages == null) TEXT_FIELDS.slice(0, 2).forEach(take);
  if (event.min_age == null) TEXT_FIELDS.slice(-2).forEach(take);
  TEXT_FIELDS.slice(2, -2).forEach(take);
  take("capacity");
  if (event.free == null && event.price_min == null) ["free", "price_min", "currency"].forEach(take);
  if (Object.keys(evidence).length) event.evidence = { ...event.evidence, ...evidence };
  return event;
}
