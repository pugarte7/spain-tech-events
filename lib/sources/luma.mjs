// Luma's discover API: tech searches across Spain, AI in the main hubs and
// the Madrid and Barcelona feeds. All go through the tech filter.
import { isTech, mirrorText } from "../classify.mjs";
import { collect, inSpain, searches, spanishClock } from "../coverage.mjs";
import { enrich } from "../pages.mjs";
import { lumaSocials } from "../socials.mjs";
const API = "https://api.lu.ma/discover/get-paginated-events";
const PLACES = ["discplace-03jiEcS4mvwJuDa", "discplace-WcS4REeayDPXV4n"];
const MAX_PAGES = 6, MAX_DETAILS = 120;
const REGISTRATION = { open: "open", waitlist: "waitlist", sold_out: "full", closed: "closed" };

/** A Luma price, { cents, currency } or a bare number of cents, as [amount, currency]. */
const money = (price) => {
  const cents = typeof price === "number" ? price : price?.cents;
  return typeof cents === "number" && cents > 0 ? [cents / 100, String(price?.currency ?? "eur").toUpperCase()] : [null, null];
};

/** One entry of a Luma listing, or the answer of its event endpoints, as a source record. */
// Besides "online", Luma names the service that hosts the event.
const ONLINE = new Set(["online", "zoom", "meet", "teams", "youtube", "twitter", "discord"]);
export function record(entry, trusted = false) {
  const e = entry?.event;
  if (!e?.url || e.canceled_at || e.cancelled_at || ["private", "members-only"].includes(e.visibility)) return null;
  const geo = e.geo_address_info ?? {}, ticket = entry.ticket_info ?? {};
  const online = ONLINE.has(e.location_type);
  const country = geo.country_code || geo.country;
  if (country ? !inSpain(country) : !(online && spanishClock(e.timezone))) return null;
  const [price_min, currency] = money(ticket.price);
  const hidden = geo.mode === "obfuscated";
  // A closing date months away is a slip in the form ("one day", from February to December).
  const end = Date.parse(e.end_at) - Date.parse(e.start_at) > 31 * 86_400_000 ? null : e.end_at;
  const personal = entry.calendar?.is_personal || entry.calendar?.personal_user_api_id ||
    /^(?:personal|(?:✨\s*)?private event)$/i.test(entry.calendar?.name);
  return {
    source: "luma", source_id: e.api_id ?? e.url, title: e.name, url: `https://luma.com/${e.url}`,
    start: e.start_at, end, city: geo.city ?? null, region_hint: geo.region ?? null,
    venue: hidden ? null : geo.address ?? null, address: hidden ? null : geo.full_address ?? null,
    lat: hidden ? null : e.coordinate?.latitude ?? null, lon: hidden ? null : e.coordinate?.longitude ?? null, online,
    organizer: personal ? null : entry.calendar?.name ?? null,
    description: mirrorText(entry.description_mirror).trim() || null,
    free: ticket.is_free ?? null, price_min, currency,
    registration: ticket.is_sold_out ? (entry.waitlist_active ? "waitlist" : "full")
      : REGISTRATION[entry.registration_availability] ?? null,
    approval: ticket.require_approval ?? null, spots_left: ticket.spots_remaining ?? null,
    attendees: entry.guest_count || null, socials: personal ? null : lumaSocials(entry.calendar), trusted,
  };
}
export function parse(payload, trusted, calendar) {
  if (!Array.isArray(payload?.entries)) throw new Error("luma: missing entries");
  return payload.entries.map((entry) =>
    record(calendar && !entry?.calendar ? { ...entry, calendar } : entry, trusted)).filter(Boolean);
}

/** A listing carries no description, so an event whose title and organiser do
 * not say tech ("Stream Forward Barcelona") would be dropped unread: each of
 * those gets its description from its own page. One that cannot be read stays
 * as listed. */
export async function describe(http, result) {
  if (result.stopped) return result;
  const records = result.records ?? result;
  const seen = new Set();
  const missing = [];
  for (const event of records) {
    if (event.description || seen.has(event.source_id) || isTech(`${event.title} ${event.organizer ?? ""}`)) continue;
    seen.add(event.source_id);
    missing.push(event);
  }
  const enriched = await enrich(missing.slice(0, MAX_DETAILS), async (event) => {
    const { data } = await http.json(`https://api.lu.ma/url?url=${encodeURIComponent(event.url.split("/").pop())}`);
    event.description = mirrorText(data?.description_mirror).trim() || null;
  });
  const warning = [result.warning, enriched.warning, missing.length > MAX_DETAILS && "luma: detail limit reached"].filter(Boolean).join("; ");
  return warning ? { records, warning } : records;
}

/** Discover and community calendars use the same cursor protocol. */
export async function readPages(http, url, pages, add, calendar) {
  let cursor = null;
  for (let page = 0; page < pages; page++) {
    const payload = await http.json(`${url}&pagination_limit=50${cursor ? `&pagination_cursor=${encodeURIComponent(cursor)}` : ""}`);
    add(parse(payload, false, calendar));
    if (!payload.has_more) return;
    if (!payload.next_cursor || payload.next_cursor === cursor) throw new Error("luma: invalid next cursor");
    cursor = payload.next_cursor;
  }
  throw new Error("luma: page limit reached");
}

export async function crawl(http) {
  const feeds = [
    ...searches("ai", MAX_PAGES).map(({ lat, lon, query, pages }) => [`slug=${query}&latitude=${lat}&longitude=${lon}`, pages]),
    ...PLACES.map((id) => [`discover_place_api_id=${id}`, MAX_PAGES]),
  ];
  const result = await collect("luma", feeds, ([query, pages], add) => readPages(http, `${API}?${query}`, pages, add));
  return describe(http, result);
}

// City listings include developer meetups the host hasn't tagged as tech or
// AI. Require a clear signal in the title or the public calendar name. Never
// fetch the descriptions of the unrelated events in the general listings.
export async function nearby(http) {
  const cities = searches().filter(s => s.query === "tech");
  return collect("luma cities", cities, async ({ lat, lon }, add) => {
    const url = `${API}?latitude=${lat}&longitude=${lon}`;
    await readPages(http, url, MAX_PAGES, rows => add(rows.filter(e =>
      isTech(e.title) || (isTech(e.organizer) && /workshop|taller|meetup|\btalks?\b|\bdemo\b/i.test(e.title)))), null);
  });
}
