// What an event is about: its keywords, its broad topics, and whether it is a
// tech event at all. All three rest on the keyword vocabulary (_classify.js and
// _vocabulary.js): a topic is a group of keyword ids plus the words that name
// the subject and no technology. Files starting with _ in api/ answer no address.
import { keywordsOf as idsOf } from "./_classify.js";

const norm = (s) => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/·/g, "").toLowerCase().trim();

// --- Keywords ------------------------------------------------------------------------

// Languages people speak are read by _details.js, which can tell the language
// of an event from one that its text mentions.
export const SPOKEN = new Set(["english", "spanish", "catalan", "french", "german", "italian", "portuguese", "dutch"]);
// Words that name a technology and do not talk about it: French "j'ai", a foundation, a
// networking franchise, a trade fair next door, a course that asks for no coding, and
// "in the age of digitalisation", which opens a text about anything.
const ASIDE = /\bj'ai\b|\b(?:era de la |age of )(?:transformaci[oó]n? digital|digitalizaci[oó]n|digitalitzaci[oó]|digital transformation|digitali[sz]ation)(?!\p{L})|linux foundation|ubuntu · workers community|bni quantum|lego® serious play®?|lego serious play|satisfiability testing|(?:@|during|durante|semana del|alongside(?: [\p{L}]+){0,4} @?) ?(?:the |el |la semana del )?(?:mwc|mobile world congress)|\b(?:sin|sense|without|no)\s+(?:[\p{L}']+\s+){0,4}(?:programar|programaci[oó]n?|programming|coding|c[oó]digo|codi|code)(?!\p{L})/giu;
// "Vibe coding" is one name: it does not make an evening of founders a programming event.
const heard = (s) => String(s ?? "").replace(/[’´`]/g, "'").replace(ASIDE, " ").replace(/\bvibe[ -]cod(?=ing|e\b)/gi, "vibecod");
/** The keyword ids a title and a text name. */
export const keywordsOf = (title, text = "") => idsOf(heard(title), heard(text)).filter((id) => !SPOKEN.has(id));
/** The ids a text has only in words that do not talk about them. */
export const asidesOf = (text) => { const meant = new Set(idsOf(heard(text))); return idsOf(text).filter((id) => !meant.has(id)); };

// --- Topics --------------------------------------------------------------------------

// [ids that mean the topic, words that name it]. The first twelve are what the
// MCP has always filtered by: their names do not change.
const TOPICS = {
  ai: ["ai machine-learning deep-learning llm ai-agents agent-skills conversational-ai mlops inference computer-vision nlp claude chatgpt openai gemini grok copilot codex local-ai mcp rag vibe-coding physical-ai generative-media ai-governance pytorch tensorflow",
    /\b(gpt|modelos fundacionales|algorithmic|harness(?:es)?|humans? in the loop|madai)\b/],
  data: ["sql nosql postgresql mysql mongodb snowflake databricks spark hadoop airflow dbt flink etl data-warehouse bi data-analysis data-science data-engineering big-data data-governance databases vector-search process-mining gis statistics kafka",
    /(?<!proteccion de |centros? de |audiovisuales |the )\b(data|datos|dades|datathon|datolada)\b(?! ?(?:cent(?:er|re)s?|protection|privacy|personal))/],
  web: ["javascript typescript react angular vue svelte nextjs html-css tailwind php laravel symfony django rails wordpress woocommerce drupal joomla shopify prestashop magento sitecore web-development frontend nodejs wasm",
    /\b(web ?dev|webs|css|(?:sitios?|llocs?|tu|teva|teu|un|una|crea\w*|disen\w+|dissen\w+) webs?)\b/],
  mobile: ["android ios flutter react-native swift kotlin", /\b(apps? moviles?|mobile(?! social)|swiftui|desarrollo movil|nsspain)\b/],
  cloud: ["cloud aws gcp azure kubernetes docker terraform ansible serverless observability devops sre ci-cd cncf service-mesh gitops platform-engineering finops edge-computing virtualization red-hat sysadmin data-centers linux lpic",
    /\b(infra(?:structure)?|infraestructura (?:digital|it|ti)|sysadmins?|sistemes informatics|sistemas informaticos|windows server|servidores|respuesta a incidentes|incidentes? critico|recuperacion del servicio)\b/],
  security: ["cybersecurity pentesting soc iam iso-27001 soc2 privacy cryptography isc2 isaca ec-council isms-forum sans nis2 dora supply-chain-security critical-infrastructure compliance",
    /\b(security|espana-?sec|seguridad(?! (?:vial|laboral|social|y salud|alimentaria|privada|de maquinas))|seguretat|infosec|hackers?|hacken|hackron|h-c0n|hackea\w*|forma segura|es segura la|(?:contenedores|containers) seguros|(?:ia|ai|inteligencia artificial|codigo|software) segur[ao]|hardening|firewalls?|cortafuegos|vpn|ipsec|(?:computacion|computo) confidencial|confidential computing|fraude)\b/],
  blockchain: ["crypto solidity", /\b(bitcoin|web3|cripto(?:monedas?|activos?)?)\b/],
  product: ["product-management ux digital-design figma design-systems ux-research product-analytics agile itil safe power-platform low-code salesforce atlassian odoo sap dynamics servicenow crm microsoft-365 google-workspace",
    /\b(n8n|power automate|automatizacion digital|automatitzacio i processos|product(?:o)? (?:digital|discovery|leaders?|people|ops|led|build)|producttank|ui|erp|no-?code|low-?code|user stories|retrospectivas|pmp|pmi-acp|project management professional|service design|prototipado|sin programar|sense programar|procesos digitales|processos digitals|digitaliza(?:r)? tu)\b/],
  startups: ["startups venture-capital saas", /\b(founders?|fundador[ae]s?|emprend\w+|inversores|investors?|demo day|fundrais\w+|pitch|vcs|scale-?ups?|entrepreneurs?|venture|incubadora|aceleradora|go-to-market|open innovation|south summit)\b/],
  gamedev: ["gaming unity unreal game-jam", /\b(game ?(?:dev\w*|creators?|designers?)|videojuegos?|videojocs?|gamers?|game (?:fest|jams?)|gamesforum)\b/],
  languages: ["python java kotlin scala golang rust cpp csharp dotnet ruby elixir erlang clojure haskell swift dart javascript typescript php r-language spring", /\b(gophers?|pycon|pycamp|pyday|jug|dotnetconf|java\w* user group)\b/],
  hardware: ["iot arduino raspberry-pi embedded fpga electronics semiconductors photonics 3d-printing drones robotics quantum space aerospace plc lego", /\b(hardware|new ?space|space ?tech(?:nolog\w+)?|satelit\w+|satellites?|aeroespacial|cubesat|microcontrolador\w*|sensor(?:s|es)?|biosensor\w*|impresoras? 3d|chips?|antenna measurements|arquitectura de(?: los)? computador\w*|electron devices|gpus?|cuda|integrated systems|sistemas de integracion|comptia a\+)(?!\w)/],
  programming: ["programming software-engineering software-architecture backend api microservices distributed-systems compilers python java javascript typescript golang rust cpp csharp dotnet kotlin ruby php spring scala elixir haskell scratch git",
    /\b(programar|programador[ae]?s?|programadores|programa(?:cion|cio)|programming|desarrollador\w*|desarrollo de(?:l)? software|desenvolupament|developers?|developing|devs|codigo|codi|codemotion|dev(?:bcn|fest|con|day|conf)\w*|programa proyectos|programan?|coding|github copilot)\b/],
  devops: ["devops sre ci-cd gitops platform-engineering terraform ansible observability git", /\b(devops\w*|infraestructura como codigo|sdlc)\b/],
  testing: ["testing test-automation istqb", /\b(testers?|qa|tdd)\b/],
  design: ["ux digital-design figma design-systems accessibility 3d-modeling blender", /\b(ux|ui|disen(?:o|adora?s?) (?:grafico|de interfaces|digital|web|ux)|designers?|product design)\b/],
  networks: ["networking telecom cisco", /\b(telecom\w*|[56]g|redes (?:de (?:datos|corporativas|telecom\w*|ordenadores)|informaticas)|internet exchange|network (?:engineer\w*|automation|security)|(?:optical|wireless|computer|mobile) networks?|wireless communications|communication systems|vpn|ipsec|firewalls?|router|cilium(?:con)?)\b/],
  opensource: ["open-source gsoc fediverse", /\b(open ?source|software libre|sig libre|sig lliure|codigo abierto|free software|copyleft|libreoffice|gnu|eslibre|lf decentralized trust)\b/],
  robotics: ["robotics drones lego first-lego-league", /\b(robotica|robotics?|cobots?)\b/],
  quantum: ["quantum", /\b(cuantic[ao]s?|quantic[ao]?s?)\b/],
  industry: ["industry-4.0 plc digital-twins bim critical-infrastructure", /\b(industria(?:l(?:es)?)?|industry|industrials?|automatizacion y robotica|manufactur\w+|fabricacion|factory|terminal automation|supply chain|seguridad de maquinas)\b/],
  marketing: ["digital-marketing seo ecommerce shopify adtech prestashop magento woocommerce", /\b(marketing|e-?commerce|growth (?:marketing|hacking|open space|teams?|leaders?)|go-to-market|ventas online|vender mas|comercio electronico|presencia digital|(?:creacion|creacio|crea|crear|marketing) (?:de )?(?:contenidos?|continguts?)|user acquisition|adobe analytics)\b/],
  education: ["edtech first-lego-league", /\b(educa(?:cion|tiv[oa]s?|tion(?:al)?|cio)|docentes?|docencia|docent|escolares|aula|profesorado|maestros|e-?learning|edutech|inted|edulearn\w*|first lego league|ciberliga|jovenes programadores|escuelas?|bachillerato|formacion profesional|formacion superior|estudiantes|estudiants|jornada fp|makey makey|scratch)\b/],
  diversity: ["women-in-tech", /\b(women|woman\w*|mujer(?:es)?|dones|dona|female|girls|chicas|lgtbi\w*|diversidad|diversity|inclusion|mirada de genero|genero en|ladies|shessions)\b/],
};
export const TOPIC_NAMES = Object.keys(TOPICS);
// The rest refine these or name an audience: a brunch for women is not a tech event.
const MAIN = new Set(TOPIC_NAMES.slice(0, 12));

const GROUPS = TOPIC_NAMES.map((name) => [name, new Set(TOPICS[name][0].split(" ")), new RegExp(TOPICS[name][1].source, "g")]);
// How many different words or keywords of a text point at each topic.
function hits(text, ids) {
  const found = new Map();
  for (const [name, group, pattern] of GROUPS) {
    const known = ids.filter((id) => group.has(id)).length;
    const words = [...text.matchAll(pattern)].map((m) => m[0]);
    if (known || words.length) found.set(name, Math.max(known, new Set(words).size));
  }
  return found;
}

// How many a description has to give: two when the title already names a subject,
// because a description also tells what its speakers do.
// People named in a description are who may come, not what it is about.
const PEOPLE = /\b(programador[ae]?s|programadores|desarrollador[ae]?s|developers|devs|designers|disenador[ae]?s|estudiantes|estudiants|students|docentes|maestros|profesorado|escuelas?)\b/g;
const LISTING = /(?:hablar (?:de|sobre)|(?:talk|chat) about|empresas tecnologicas:|\bseas) [^.]*,[^.]*(?:,| [oyu] | or | and )/;
const TAGS = /(?:^\W*|\. )[a-z][a-z0-9-]*(?:, [a-z][a-z0-9-]*){1,5}\.?\s*$/;
const UNDER_A_TITLE = 2, UNDER_A_NAME = 1;
/** The topics of an event: what its title names, and what the rest of its text insists on. */
export function topicsOf(title, text = "") {
  const plain = (s) => norm(heard(s));
  const named = hits(plain(title), keywordsOf(title));
  const said = text ? hits(plain(text).replace(PEOPLE, " "), keywordsOf("", text)) : new Map();
  // "Coffee to talk about AI, code, security or business" is about none of them.
  // A few tags in place of a description ("telecom, api-platform.") were chosen: each counts.
  if (TAGS.test(text ?? "")) return TOPIC_NAMES.filter((name) => named.has(name) || said.has(name));
  const listing = !named.size && (said.size > 4 || LISTING.test(plain(text)));
  return TOPIC_NAMES.filter((name) => {
    if (named.has(name)) return true;
    return (said.get(name) ?? 0) >= (named.size || listing ? UNDER_A_TITLE : UNDER_A_NAME);
  });
}

// --- Is it a tech event? ---------------------------------------------------------------

// 1. Yes: it is about digital technology or the engineering that makes it, or
//    it is for the people who build it, their coffees included.
// 2. No: technology is only the means, the venue, one panel of another trade's
//    congress or a word in the organiser's name; nor business, jobs, money or leisure.
// 3. In doubt (digital culture, basic skills, trades going digital, a title that
//    says nothing) it stays, marked `borderline`, and is listed after the rest.
const GENERIC_TECH = /\b(tech(?!no\b|ni[cq])\w*|\w+tech|digital twins?|it|ti|tic|sysadmins?|hacklabs?|e-?learning|e-?government|tecnolog\w+|technolog\w+|software|developers?|desarrollador\w*|programa(cion?|dor\w*)|coding|codigo|\bcode\b|engineer\w*|ingenier\w+ (de )?(software|datos)|open ?source|hackers?|devs?|api|geeks?|informatic\w+|github|gitlab|codex|finops|devfest|codemotion|it summit|cyber(?!punk)\w*|ciber\w*|[a-z]*jug|pydata|linux|(fin|ed|health|deep|legal|prop|climate|clean|gov|insur|reg)tech|techies|xr(?:4\w+)?|realidad (virtual|aumentada)|a11y|accesibilidad web|qa|testing|istqb|e-?commerce|opentelemetry|gophers?|go (ug|user group|meetup)|nis2|make(r)?spaces?|c[it]o|ciso|open innovation challenge|advanced factories|digitalizacion educativa)\b/;
const NOT_TECH = new RegExp("\\b(" + [
  // Parties, sport and hobbies
  "dj", "tardeo", "tech house", "techno", "speed dating", "(?:coffee|heartbeat) run", "run(?:ning)? club", "social run", "drinks club", "spy soiree", "cuffing", "pitch your friend", "after dark", "casino night", "poker", "nye", "nochevieja", "ice barcelona", "exposicion(?=:)",
  "yoga", "tantra", "somatic", "wine", "vino", "experiencia culinaria", "manualidades", "conocer (?:gente|en buen plan)", "language exchange", "intercambio de idiomas", "the unity reunion",
  "club de (?:videojuegos|lectura|cine|debate)", "(?:camaras? )?fotografic\\w+", "fotografia",
  // Money and general business
  "inversores sma", "property deal network", "forinvest", "(?:antes de|como|donde|para) invertir", "capital markets", "mercados? de capitales", "subvenciones", "(?:tus|sus|las) finanzas", "finanzas personales", "commercial effectiveness",
  // Office software, other trades and thought
  "hojas? de calculo", "seguridad y expediente de producto", "materials? sciences? and engineering", "kids", "ninos", "ninas", "philosophy", "filosofia", "emotional intelligence", "renta (?:cripto|20\\d\\d)", "declaracion de la renta",
].join("|") + ")\\b");
// Games that need no computer, and music to dance to ("Latin Tech" is a style): a hacklab
// that hosts them does not make them tech, a title that names a technology does.
const PLAY = /\b(?:reggaeton|perreo|latin tech|(?:latin|afro|deep) house|game nights?|(?:noches?|tardes?|nits?|torneos?) de (?:juegos|jocs)|(?:juegos?|jocs?) de (?:mesa|taula|rol|cartas)|board ?games?|billar|futbolin|ajedrez|escacs|chess)\b/;
// Read one by one, because their words do not tell: beers for people who like outer space or for
// the self-employed, an evening to create anything, a tour that does not say what it is.
const READ = /\bspace friends\b|\bbeer & business networking\b|^\[crea\]|\bhuma world tour\b/;
/** A title that is never a tech event, whoever hosts it. */
export const offTopic = (title) => NOT_TECH.test(norm(title)) || READ.test(norm(title)) || (PLAY.test(norm(title)) && !sure(topicsOf(title)) && !namesTech(title));

const TEDX = /\btedx[a-z0-9]*\b|\bted x\b/;
const HACKATHON = /hackath?on|hackaton|\bhack ?(day|night|week|fest|edition)|datathon|ideathon|vibeathon|buildathon|game ?jam|\bmalagajam\b|\bctf\b|\bhack(upc|udc|eps|asturias|uc3m|on|bcn)\b/;
export function isTech(text) {
  const t = norm(heard(text));
  if (NOT_TECH.test(t)) return false;
  return GENERIC_TECH.test(t) || TEDX.test(t) || HACKATHON.test(t) || topicsOf(text).some((name) => MAIN.has(name));
}
/** How many of the main topics a text touches: what a listing that is not all about tech has to show. */
export const mainTopics = (text) => topicsOf(text).filter((name) => MAIN.has(name)).length;

// Topics other trades share: an event with these alone may not be about technology.
const SHARED = new Set(["startups", "marketing", "education", "diversity", "industry", "product"]);
const sure = (topics) => topics.some((name) => !SHARED.has(name));
// Keywords of trades and trends: they name no technology by themselves.
const NO_TECH_IDS = new Set(("startups venture-capital hiring digital-marketing energy mobility project-management travel logistics digital-transformation "
  + "digital-humanities govtech edtech healthtech biotech deep-tech smart-cities women-in-tech compliance industry-4.0 statistics privacy ecommerce insurance retail media").split(" "));
const namesTech = (text) => keywordsOf(text).some((id) => !NO_TECH_IDS.has(id));
// Subjects seen from outside: thought, law, culture, or business that borrows the word.
const FROM_OUTSIDE = /\b(and business networking|proteccion de datos|intellectual property|propiedad intelectual|derechos? de autor|coaching|psicoterapia|humanidades(?! digitales)|geopolitica|venture capital|nomad|neuroscience|neurociencia|cognitive science|renewable energ\w+|energias renovables|libraries|bibliotecas)\b/;
// Lists of tech conferences, of computing research and of security contests, and
// the calendar of those who run tech communities: a bare title there is no doubt.
const TECH_LISTS = new Set(["developers.events", "confs.tech", "techconf", "research", "ctftime", "communitybuilders"]);
// Hosts whose whole agenda is for people who build technology, their breakfasts
// included. A university, a chamber or a founders' café is not one.
const TECH_HOSTS = /\b(community builders|exponential|innovators hub|i2cat|cluster digital|encuentros en la tercera fase|bitcanario)\b/;
// A hackathon builds something, except when it asks for ideas about people's lives.
const IDEAS = /\b(humanizacion|economia plateada|longevidad|ideas innovadoras|innovacion social)\b/;
// A description that says who comes or what it is about, not that "technology" helps.
const FOR_BUILDERS = /\b(tech|tecnologic[ao]s?|software|developers?|informatic[ao]s?|(?:apasionad[oa]s|aficionad[oa]s|profesionales) (?:de|por) la (?:tecnologia|informatica))\b/;
// Places made for building things. A technology park or a faculty says nothing.
const WORKSHOPS = /\b(hack ?labs?|hackerspaces?|maker ?spaces?|fab ?labs?)\b/;
/** "yes", "borderline" or "no" for a title, its organiser, venue, description and kind, and the list it comes from. */
export function relevance({ title, organizer = "", venue = "", description = "", source = "", type = "" }) {
  const t = norm(title);
  if (offTopic(title)) return "no";
  if (FROM_OUTSIDE.test(t)) return "borderline";
  const named = topicsOf(title);
  if (sure(named) || namesTech(title) || TECH_LISTS.has(source)) return "yes";
  const host = norm(organizer), about = norm(description);
  if (HACKATHON.test(t) || type === "hackathon" || /^hackath?on\b/.test(about)) return IDEAS.test(`${t} ${about}`) ? "borderline" : "yes";
  if (TEDX.test(t)) return "borderline";
  const words = t.replace(/\btech(nolog\w+)?\b(?= (?:and|&) business)/g, "");
  if (GENERIC_TECH.test(words) || GENERIC_TECH.test(host) || TECH_HOSTS.test(host) || WORKSHOPS.test(norm(venue)) || sure(topicsOf(organizer))) return "yes";
  return sure(topicsOf("", description)) || FOR_BUILDERS.test(about) ? "yes" : "borderline";
}
