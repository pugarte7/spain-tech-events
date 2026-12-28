// What an event says, in Spanish or English. Its own title, place and text stay as they are.
let es = true;
const t = (spanish, english) => (es ? spanish : english);
const locale = () => t("es-ES", "en-GB");

const TYPES = { meetup: ["Meetup"], conference: ["Conferencia", "Conference"], workshop: ["Taller", "Workshop"], hackathon: ["Hackathon"],
  competition: ["Competición", "Competition"], talk: ["Charla", "Talk"], networking: ["Networking"], tedx: ["TEDx"], event: ["Evento", "Event"],
  course: ["Curso", "Course"] };
const TOPICS = { ai: ["IA", "AI"], data: ["Datos", "Data"], web: ["Web"], mobile: ["Móvil", "Mobile"], cloud: ["Cloud"], security: ["Ciberseguridad", "Cybersecurity"],
  blockchain: ["Blockchain"], product: ["Producto", "Product"], startups: ["Startups"], gamedev: ["Videojuegos", "Games"],
  languages: ["Lenguajes", "Languages"], hardware: ["Hardware"], programming: ["Programación", "Programming"], devops: ["DevOps"], testing: ["Testing"],
  design: ["Diseño", "Design"], networks: ["Redes", "Networks"], opensource: ["Código abierto", "Open source"], robotics: ["Robótica", "Robotics"],
  quantum: ["Cuántica", "Quantum"], industry: ["Industria", "Industry"], marketing: ["Marketing"], education: ["Educación", "Education"], diversity: ["Diversidad", "Diversity"] };
// The keywords whose name is not the key with a capital letter. One name is the same in both languages.
const WORDS = { "3d-modeling": ["Modelado 3D", "3D modelling"], "3d-printing": ["Impresión 3D", "3D printing"], abap: ["ABAP"], accessibility: ["Accesibilidad", "Accessibility"],
  adtech: ["Publicidad digital", "Ad tech"], aerospace: ["Aeroespacial", "Aerospace"], "agent-skills": ["Agentes de IA", "AI agents"], "ai-agents": ["Agentes de IA", "AI agents"],
  "ai-governance": ["Gobierno de la IA", "AI governance"], api: ["API"], automation: ["Automatización", "Automation"], automotive: ["Automoción", "Automotive"], aws: ["AWS"],
  bi: ["BI"], bim: ["BIM"], biotech: ["Biotecnología", "Biotech"], chatgpt: ["ChatGPT"], "ci-cd": ["CI/CD"], cncf: ["CNCF"], cobol: ["COBOL"],
  compilers: ["Compiladores", "Compilers"], compliance: ["Normativa", "Compliance"], comptia: ["CompTIA"], "computer-vision": ["Visión artificial", "Computer vision"],
  "conversational-ai": ["IA conversacional", "Conversational AI"], cpp: ["C++"], "creative-coding": ["Programación creativa", "Creative coding"],
  "critical-infrastructure": ["Infraestructuras críticas", "Critical infrastructure"], crm: ["CRM"], crypto: ["Cripto", "Crypto"], cryptography: ["Criptografía", "Cryptography"],
  csharp: ["C#"], cybersecurity: ["Ciberseguridad", "Cybersecurity"], "data-analysis": ["Análisis de datos", "Data analysis"], "data-centers": ["Centros de datos", "Data centres"],
  "data-engineering": ["Ingeniería de datos", "Data engineering"], "data-governance": ["Gobierno del dato", "Data governance"], "data-science": ["Ciencia de datos", "Data science"],
  databases: ["Bases de datos", "Databases"], dbt: ["dbt"], "digital-design": ["Diseño digital", "Digital design"], "digital-humanities": ["Humanidades digitales", "Digital humanities"],
  "digital-marketing": ["Marketing digital", "Digital marketing"], "digital-sovereignty": ["Soberanía digital", "Digital sovereignty"],
  "digital-transformation": ["Transformación digital", "Digital transformation"], "digital-twins": ["Gemelos digitales", "Digital twins"],
  "distributed-systems": ["Sistemas distribuidos", "Distributed systems"], dora: ["DORA"], dotnet: [".NET"], drones: ["Drones"], "ec-council": ["EC-Council"],
  ecommerce: ["Comercio electrónico", "E-commerce"], edtech: ["Tecnología educativa", "Edtech"], electronics: ["Electrónica", "Electronics"],
  embedded: ["Sistemas embebidos", "Embedded systems"], energy: ["Energía", "Energy"], etl: ["ETL"], fastapi: ["FastAPI"], fediverse: ["Fediverso", "Fediverse"], finops: ["FinOps"],
  "first-lego-league": ["FIRST LEGO League"], "fp-a": ["Planificación financiera", "FP&A"], fpga: ["FPGA"], gaming: ["Videojuegos", "Games"], gcp: ["Google Cloud"],
  "generative-media": ["Imagen y vídeo con IA", "AI image and video"], gis: ["GIS"], gitops: ["GitOps"], golang: ["Go"], "google-workspace": ["Google Workspace"], govtech: ["Administración digital", "Govtech"],
  gpu: ["GPU"], graphql: ["GraphQL"], grc: ["GRC"], grpc: ["gRPC"], gsoc: ["Google Summer of Code"], healthtech: ["Salud", "Health"], hiring: ["Empleo", "Hiring"], hpc: ["HPC"],
  "html-css": ["HTML y CSS", "HTML and CSS"], iam: ["Identidades", "Identity"], "industry-4.0": ["Industria 4.0", "Industry 4.0"], inference: ["Inferencia", "Inference"], ios: ["iOS"],
  iot: ["IoT"], isaca: ["ISACA"], isc2: ["ISC2"], "isms-forum": ["ISMS Forum"], "iso-27001": ["ISO 27001"], istqb: ["ISTQB"], itil: ["ITIL"], javascript: ["JavaScript"], lego: ["LEGO"],
  "liquid-galaxy": ["Liquid Galaxy"], llm: ["LLM"], "local-ai": ["IA local", "Local AI"], logistics: ["Logística", "Logistics"], lpic: ["LPIC"], matlab: ["MATLAB"], mcp: ["MCP"],
  media: ["Medios", "Media"], microservices: ["Microservicios", "Microservices"], "microsoft-365": ["Microsoft 365"], mlops: ["MLOps"], mobility: ["Movilidad", "Mobility"],
  mongodb: ["MongoDB"], mysql: ["MySQL"], nestjs: ["NestJS"], networking: ["Redes", "Networks"], nextjs: ["Next.js"], nis2: ["NIS2"], nlp: ["NLP"], nodejs: ["Node.js"], nosql: ["NoSQL"],
  "objective-c": ["Objective-C"], observability: ["Observabilidad", "Observability"], "open-source": ["Código abierto", "Open source"], openai: ["OpenAI"], payments: ["Pagos", "Payments"],
  photonics: ["Fotónica", "Photonics"], php: ["PHP"], "physical-ai": ["IA física", "Physical AI"], plc: ["PLC"], postgresql: ["PostgreSQL"], "power-platform": ["Power Platform"], prestashop: ["PrestaShop"],
  privacy: ["Privacidad", "Privacy"], "product-analytics": ["Analítica de producto", "Product analytics"], "product-management": ["Gestión de producto", "Product management"],
  "project-management": ["Gestión de proyectos", "Project management"], proptech: ["Tecnología inmobiliaria", "Proptech"], "proptech-construction": ["Construcción", "Construction"],
  "python-institute": ["Python Institute"], pytorch: ["PyTorch"], "r-language": ["R"], rabbitmq: ["RabbitMQ"], rag: ["RAG"], "raspberry-pi": ["Raspberry Pi"], "react-native": ["React Native"],
  "recommender-systems": ["Sistemas de recomendación", "Recommender systems"], "red-hat": ["Red Hat"], robotics: ["Robótica", "Robotics"], saas: ["SaaS"], safe: ["SAFe"], sans: ["SANS"], sap: ["SAP"],
  "sap-analytics": ["SAP Analytics"], semiconductors: ["Semiconductores", "Semiconductors"], seo: ["SEO"], servicenow: ["ServiceNow"], "smart-cities": ["Ciudades inteligentes", "Smart cities"],
  soc: ["SOC"], soc2: ["SOC 2"], "software-architecture": ["Arquitectura de software", "Software architecture"], "software-engineering": ["Ingeniería de software", "Software engineering"],
  space: ["Espacio", "Space"], sql: ["SQL"], sre: ["SRE"], statistics: ["Estadística", "Statistics"], "supply-chain-security": ["Seguridad de la cadena de suministro", "Supply chain security"],
  sustainability: ["Sostenibilidad", "Sustainability"], sysadmin: ["Sistemas", "Systems"], telecom: ["Telecomunicaciones", "Telecoms"], tensorflow: ["TensorFlow"],
  "test-automation": ["Pruebas automáticas", "Test automation"], travel: ["Turismo", "Travel"], typescript: ["TypeScript"], ux: ["UX"], "ux-research": ["Investigación UX", "UX research"],
  "vector-search": ["Búsqueda vectorial", "Vector search"], "venture-capital": ["Capital riesgo", "Venture capital"], virtualization: ["Virtualización", "Virtualisation"], wasm: ["WebAssembly"],
  "web-development": ["Desarrollo web", "Web development"], webgl: ["WebGL"], "women-in-tech": ["Mujeres en tecnología", "Women in tech"], woocommerce: ["WooCommerce"], wordpress: ["WordPress"],
  "workflow-automation": ["Automatización", "Automation"], xr: ["Realidad virtual", "XR"] };
// These say the language of the event, which is not a subject.
const SPOKEN = new Set(["english", "spanish", "catalan", "french", "german", "italian", "portuguese", "dutch"]);
const LEVELS = { beginner: ["Inicial", "Beginner"], intermediate: ["Intermedio", "Intermediate"], advanced: ["Avanzado", "Advanced"] };
const LANGUAGES = { es: ["español", "Spanish"], en: ["inglés", "English"], ca: ["catalán", "Catalan"], eu: ["euskera", "Basque"], gl: ["gallego", "Galician"] };
const SIGNUP = { restricted: ["Con requisitos", "Restricted"], waitlist: ["En espera", "Waitlist"], closed: ["Cerrada", "Closed"], full: ["Completa", "Full"],
  not_open_yet: ["Sin abrir", "Not open yet"], members_only: ["Solo socios", "Members only"], invite_only: ["Con invitación", "Invite only"] };

const named = (table, key) => (Object.hasOwn(table, key) ? table[key][es ? 0 : table[key].length - 1] : null);
const typeOf = (e) => (e.training ? "course" : Object.hasOwn(TYPES, e.type) ? e.type : "event");
const plain = (s) => String(s ?? "").replace(/\[([^\]]*)\]\([^)]*\)?/g, "$1").replace(/\*\*|^#+ /g, "").replace(/\s+/g, " ").trim();
const titleOf = (e) => plain(e.title).replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "") || plain(e.title);
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const many = (n) => n.toLocaleString(locale());

// Titles, places and descriptions are other people's text: always escaped.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// A separator stays on the line of the words around it. WebKit breaks at one even between hard spaces.
const held = (s) => s.replace(/ ([·|–—:/-]) /g, "\u00a0$1\u00a0");
const text = (s) => held(plain(s)).split(/([^ \u00a0]+\u00a0.\u00a0[^ \u00a0]+|\bC\/ \S+|\p{L}+-\p{L}+)/gu)
  .map((part, i) => (i % 2 && part.length <= 24 ? `<span class="joined">${esc(part)}</span>` : esc(part))).join("");
function safe(value) {
  try {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}
const hostOf = (url) => new URL(url).host.replace(/^www\./, "");
const link = (url) => `href="${esc(url)}" target="_blank" rel="noopener noreferrer"`;

// --- Dates, in the event's own time ----------------------------------------------------

const zoneOf = (e) => (e.region === "CN" ? "Atlantic/Canary" : "Europe/Madrid");
const onDay = (day, options) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: "UTC" }).format(new Date(day + "T12:00:00Z")).replace(/\.|,/g, "");
/** «2 horas», «1 hora y media», «50 minutos». */
function span(hours) {
  const whole = Math.floor(hours), rest = Math.round((hours - whole) * 60), h = `${many(whole)} ${whole === 1 ? t("hora", "hour") : t("horas", "hours")}`;
  if (rest === 60) return span(whole + 1);
  if (!whole) return `${rest} ${t("minutos", "minutes")}`;
  return !rest ? h : rest === 30 && es ? `${h} y media` : `${whole} h ${rest} min`;
}
function dates(e) {
  // Only the month is announced: no day to draw, and no thirty-one days either.
  if (e.date_precision === "month") return { days: [e.date], hours: "", long: "", month: onDay(e.date, { month: "long", year: "numeric" }) };
  const zone = zoneOf(e), timed = (v) => (/T/.test(v ?? "") ? new Date(v) : null), start = timed(e.start), end = timed(e.end);
  const clock = (d) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(d);
  // A party that ends at two in the morning is still one evening.
  const last = !end ? e.end ?? e.date : start && end - start < 16 * 3600e3 ? e.date
    : new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(end - 1));
  const days = last > e.date ? [e.date, last] : [e.date], one = days.length === 1;
  const hours = !start ? "" : !one ? t(`Desde las ${clock(start)}`, `From ${clock(start)}`) : end > start ? `${clock(start)} ${t("a", "to")} ${clock(end)}` : clock(start);
  const length = e.duration_hours ?? (one && start && end > start ? (end - start) / 3600e3 : null);
  return { days, hours, long: length ? span(length) : "" };
}
const noDay = () => t("día por confirmar", "day to be confirmed");
/** In one line, for the list of the end. */
function when(e) {
  const { days, hours, month } = dates(e), short = (day) => onDay(day, { day: "numeric", month: "short" });
  if (month) return `${upper(month)}, ${noDay()}`;
  const day = days.length === 1 ? `${upper(onDay(e.date, { weekday: "short" }))} ${short(e.date)}`
    : `${days[0].slice(0, 7) === days[1].slice(0, 7) ? Number(days[0].slice(8)) : short(days[0])} ${t("a", "to")} ${short(days[1])}`;
  return day + (hours ? `, ${hours.charAt(0).toLowerCase()}${hours.slice(1)}` : "");
}

// --- Place, price and the rest -----------------------------------------------------------

/** The city, and the address without what the city already says. */
function place(e) {
  if (e.online && !e.city) return { city: "Online", full: "" };
  const city = e.city ?? (e.region === "CN" ? "Canarias" : e.region_name) ?? "", known = new Set([city, e.region_name, "Spain", "España"].filter(Boolean).map((s) => s.toLowerCase()));
  const parts = (s) => plain(s).split(/\s*[,|]\s*/).map((p) => (city && p.toLowerCase().startsWith(city.toLowerCase()) ? p.slice(city.length).replace(/^\s*[-–:]\s*/, "") : p))
    .filter((p) => p && !known.has(p.toLowerCase()) && !/^\d{5}\b/.test(p));
  const key = (s) => plain(s).normalize("NFD").replace(/de(?=\p{Lu})|\bde\b|\p{Mark}|\s/gu, "").toLowerCase();
  const venue = key(e.venue) === key(e.organizer) ? [] : parts(e.venue);
  const address = parts(e.address), said = venue.join(" ").toLowerCase();
  return { city, full: [...new Set([...venue, ...(said.includes(address.join(" ").toLowerCase()) ? [] : address)])].join(", ") };
}
function price(e) {
  if (e.free === true) return t("Gratis", "Free");
  if (!(e.price_min > 0)) return e.free === false ? t("De pago", "Paid") : null;
  return e.price_min.toLocaleString(locale(), { style: "currency", currency: e.currency ?? "EUR", minimumFractionDigits: Number.isInteger(e.price_min) ? 0 : 2 });
}
/** Its topics by name; one that another already says («Industria», «Industria 4.0») is left out. */
function topicsOf(e) {
  const keywords = (e.keywords ?? []).filter((k) => !SPOKEN.has(k));
  const names = [...new Set([...(e.topics ?? []), ...keywords].map((k) => named(WORDS, k) ?? named(TOPICS, k) ?? upper(k.replaceAll("-", " "))))];
  return names.filter((name) => !names.some((other) => other !== name && ` ${other} `.toLowerCase().includes(` ${name} `.toLowerCase())));
}
/** Short facts, the most useful first: the value and the word that explains it. */
function facts(e) {
  const { spots_left: left, capacity: room } = e, again = (e.series?.matching_dates ?? 1) - 1, cost = price(e), day = e.signup_until && onDay(e.signup_until, { day: "numeric", month: "short" }), { days, hours, long } = dates(e);
  // Only a language the event names: the one its text is written in proves nothing.
  const spoken = e.language_basis === "stated" ? (e.languages ?? []).map((k) => named(LANGUAGES, k) ?? k) : [], signup = named(SIGNUP, e.registration);
  return [
    cost && [cost, e.price_min > 0 && !e.free ? t("desde", "from") : t("entrada", "ticket")],
    left === 0 ? [t("Completo", "Full"), t("sin plazas", "no places")] : left ? [room ? `${many(left)} ${t("de", "of")} ${many(room)}` : many(left), t("plazas libres", "places left")] : room && [many(room), t("plazas", "places")],
    again > 0 && [t(`${many(again)} más`, `${many(again)} more`), again === 1 ? t("fecha", "date") : t("fechas", "dates")],
    e.cfp_status === "open" && e.cfp_end && [`${t("Hasta", "Until")} ${new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).format(new Date(e.cfp_end)).replace(".", "")}`, t("ponencias", "talk proposals")],
    long && (days.length > 1 || !hours) && [long, t("en total", "in total")],
    e.level && (Object.hasOwn(LEVELS, e.level) ? [named(LEVELS, e.level), t("nivel", "level")] : [t("Todos", "All"), t("los niveles", "levels")]),
    spoken.length && [upper(new Intl.ListFormat(locale()).format(spoken)), spoken.length > 1 ? t("idiomas", "languages") : t("idioma", "language")],
    day ? [`${t("Hasta", "Until")} ${day}`, t("inscripción", "sign-up")] : signup ? [signup, t("inscripción", "sign-up")] : e.approval && [t("Con aprobación", "By approval"), t("inscripción", "sign-up")],
    e.certificate && [t("Certificado", "Certificate"), t("incluido", "included")],
    e.food && [t("Comida", "Food"), t("incluida", "included")],
    e.min_age && [e.max_age ? `${e.min_age} ${t("a", "to")} ${e.max_age}` : `${t("Desde", "From")} ${e.min_age}`, t("años", "years old")],
  ].filter(Boolean).map(([value, name]) => ({ value, name }));
}
/** The open lists it came from whose licence asks to be named, all of them. */
function creditOf(e) {
  const lists = (e.credits ?? []).filter((c) => c.license).map((c) => `${plain(c.name)}, ${plain(c.license)}`);
  return lists.length ? `<p class="credit">${esc(`${t("Datos de", "Data from")} ${lists.join("; ")}`)}</p>` : "";
}
/** What to know before signing up. */
function warning(e) {
  const closed = { closed: ["Inscripción cerrada", "Registration closed"], full: ["Sin plazas", "Full"], waitlist: ["Con lista de espera", "Waiting list"], invite_only: ["Solo con invitación", "Invite only"],
    members_only: ["Solo para socios", "Members only"], not_open_yet: ["Inscripción sin abrir", "Registration not open yet"], restricted: ["Con requisitos para participar", "Entry requirements"] };
  const state = e.spots_left === 0 && !["waitlist", "closed"].includes(e.registration) ? t("Sin plazas", "Full") : named(closed, e.registration);
  const cost = e.free === true ? null : e.price_min > 0 ? t(`Desde ${price(e)}, lo pagas tú`, `From ${price(e)}, you pay it`) : e.free === false ? t("De pago, lo pagas tú", "Paid, you pay it") : null;
  return [state, cost].filter(Boolean).join(". ");
}
