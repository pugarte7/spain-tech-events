// Public routes are editorial choices. A spelling from a feed never becomes a path.
import { canonicalCity, norm } from "../api/_events.js";
import { clock, EVENT_ID, eventPage, isUpcoming } from "../api/_discovery.js";

export const EXCLUDED_SOURCES = new Set();
export const MIN_EVENTS = 8;

const cities = [
  "Barcelona", "Madrid", "Málaga", "Valencia", "Fuengirola", "Sevilla", "Las Palmas",
  "A Coruña", "Oviedo", "Bilbao", "Alicante", "Zaragoza", "Burgos", "Palma", "La Laguna",
  "Granada", "León", "Salamanca", "Valladolid", "Vigo", "San Sebastián", "Santander", "Pamplona",
];

// Search key, Spanish and English labels, then the two stable slugs.
const topics = [
  ["ai", "Inteligencia artificial", "AI", "inteligencia-artificial", "artificial-intelligence"],
  ["startups", "Startups", "Startups", "startups", "startups"],
  ["data", "Datos", "Data", "datos", "data"],
  ["security", "Ciberseguridad", "Cybersecurity", "ciberseguridad", "cybersecurity"],
  ["hardware", "Hardware", "Hardware", "hardware", "hardware"],
  ["product", "Producto", "Product", "producto", "product"],
  ["cloud", "Cloud", "Cloud", "cloud", "cloud"],
  ["blockchain", "Blockchain", "Blockchain", "blockchain", "blockchain"],
  ["gamedev", "Videojuegos", "Game development", "videojuegos", "game-development"],
  ["web", "Desarrollo web", "Web development", "desarrollo-web", "web-development"],
  ["mobile", "Desarrollo móvil", "Mobile development", "desarrollo-movil", "mobile-development"],
  ["languages", "Programación", "Programming", "programacion", "programming"],
];
const types = [
  ["hackathon", "Hackathons", "Hackathons", "hackathons", "hackathons"],
  ["meetup", "Meetups", "Meetups", "meetups", "meetups"],
  ["conference", "Conferencias", "Conferences", "conferencias", "conferences"],
  ["networking", "Networking", "Networking", "networking", "networking"],
  ["workshop", "Talleres", "Workshops", "talleres", "workshops"],
  ["competition", "Competiciones", "Competitions", "competiciones", "competitions"],
  ["tedx", "TEDx", "TEDx", "tedx", "tedx"],
  ["talk", "Charlas", "Talks", "charlas", "talks"],
];
const rootTypes = new Set(["hackathon", "meetup", "conference"]);
const paths = (es, en) => ({ es: "/eventos/" + es, en: "/en/events/" + en });
const slug = city => norm(city).replaceAll(" ", "-");
const facet = (kind, [key, es, en, spanish, english]) => ({
  kind, key, label: { es, en }, slugs: { es: spanish, en: english },
});
const filters = [...topics.map(row => facet("tema", row)), ...types.map(row => facet("tipo", row))];

function route(city, filter) {
  const town = city ? slug(city) + "/" : "";
  if (!filter) return paths(town, town);
  const { es, en } = filter.slugs;
  if (rootTypes.has(filter.key)) return { es: `/${es}/${town}`, en: `/en/${en}/${town}` };
  return paths(town + es + "/", town + en + "/");
}

function publicLink(value) {
  try {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
}

// Expired dates, courses and excluded sources must never enter either a count or a link.
function upcoming(index, time, excluded) {
  const rows = [];
  for (const e of index.events) {
    if (e.training === true || !EVENT_ID.test(e.id) || !e.title?.trim() || !isUpcoming(e, time)) continue;
    if ([e.source, e.via, ...(e.also_sources ?? [])].some(source => excluded.has(source))) continue;
    const detail = eventPage(index, e, time);
    const url = detail ? e.url : publicLink(e.register_url) ?? publicLink(e.url);
    if (!url) continue;
    const places = e.online ? [] : (e.cities?.length ? e.cities : [e.city]).map(canonicalCity);
    // With only its month announced, an event has neither begun nor can it be named as the next one.
    const undated = e.date_precision === "month";
    const start = detail?.start ?? e.start;
    const started = !undated && (start?.includes("T") ? Date.parse(start) <= time.now : e.date < time.today);
    rows.push({ e, url, places, started, undated, detail });
  }
  return rows.sort((a, b) => a.e.date.localeCompare(b.e.date) ||
    Date.parse(a.e.start) - Date.parse(b.e.start) || a.e.id.localeCompare(b.e.id));
}

export function agendas(index, previous = {}, { now = new Date(), excluded = EXCLUDED_SOURCES } = {}) {
  const all = upcoming(index, clock(now), excluded);
  const pages = [];
  function add(rows, city, filter) {
    const path = route(city, filter);
    const future = rows.filter(row => !row.started);
    const indexable = future.length >= MIN_EVENTS;
    // Once published, a combination keeps its address even at zero results.
    if (city && filter && !indexable && !Object.hasOwn(previous, path.es)) return;
    const search = city === "online" ? { lugar: "online" } : city ? { ciudad: city } : {};
    if (filter) search[filter.kind] = filter.key;
    const next = future.find(row => !row.undated);
    pages.push({ path, city, filter, search, rows, indexable, next: next?.detail ?? next?.e,
      free: rows.filter(row => row.e.free === true).length });
  }

  add(all);
  const matches = (row, filter) => filter.kind === "tema" ? row.e.topics?.includes(filter.key) : row.e.type === filter.key;
  for (const city of cities) {
    const local = all.filter(row => row.places.includes(city));
    add(local, city);
    for (const filter of filters) add(local.filter(row => matches(row, filter)), city, filter);
  }
  add(all.filter(row => row.e.online), "online");
  for (const filter of filters) add(all.filter(row => matches(row, filter)), null, filter);
  return pages;
}
