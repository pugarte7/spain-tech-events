// TED's public Spain search lists dates and venues. The event page adds
// the address and, when published, an explicit ticket link.
import { dayOf, localIso } from "../classify.mjs";
import { inSpain } from "../coverage.mjs";
import { publicUrl, socialsOf } from "../socials.mjs";
import { enrich, pages } from "../pages.mjs";

const SITE = "https://www.ted.com/tedx/events";
const TICKETS = /\b(?:tickets?|entradas?|rsvp|register|registration|inscripci[oó]n)\b/i;

function props(html) {
  const data = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!data) throw new Error("tedx: missing page data");
  return JSON.parse(data[1]).props?.pageProps;
}

function record(e) {
  const { venue } = e;
  const links = Array.isArray(e.links) ? e.links : [];
  // Some RSVP destinations are the organiser's personal LinkedIn profile.
  const tickets = [...links.filter((l) => TICKETS.test(l.name)).map((l) => l.url), e.rsvpUrl]
    .map(publicUrl).find((url) => url && !/linkedin\.com\/(?:in|pub)\/|wa\.me\/\d/i.test(url));
  const registration = e.isPrivate || e.availability === "INVITE_ONLY" ? "invite_only"
    : e.isFull || e.availability === "SOLD_OUT" ? "full" : e.ticketsComingSoon ? "not_open_yet"
    : tickets && e.availability === "SPACES_AVAILABLE" ? "open" : null;
  // Unannounced times are encoded as local midnight, with the same end or a round one.
  const zone = e.timezone === "Atlantic/Canary" ? "Atlantic/Canary" : "Europe/Madrid";
  const noEnd = e.beginAt === e.endAt;
  const dateOnly = Date.parse(localIso(dayOf(e.beginAt) + "T00:00", zone)) === Date.parse(e.beginAt);
  return {
    source: "tedx", source_id: String(e.id), title: e.title, url: SITE + "/" + e.id,
    start: dateOnly ? dayOf(e.beginAt) : e.beginAt, end: noEnd || (dateOnly && dayOf(e.endAt) === dayOf(e.beginAt)) ? null : dateOnly ? dayOf(e.endAt) : e.endAt,
    city: venue.city?.trim(), region_hint: venue.countrySubdivisionName?.replace(/\s*\(.*$/, ""),
    venue: venue.name, address: [venue.address1, venue.address2, venue.postalCode].filter(Boolean).join(", ") || null,
    lat: venue.latitude, lon: venue.longitude, online: false, organizer: e.groupName,
    description: [e.theme, e.description].filter(Boolean).join(". ") || null, keywords: e.licenseLabel,
    price_min: e.ticketPrice, currency: e.currencyCode, registration,
    register_url: registration === "open" ? tickets : null,
    socials: socialsOf(links.filter((l) => !TICKETS.test(l.name) && (l.isPrimary || /website/i.test(l.name))).map((l) => l.url)),
    fallback_type: "tedx", trusted: true,
  };
}

export async function crawl(http) {
  const result = await pages("tedx", async (page) => {
    const data = props(await http.text(SITE + "?q=Spain" + (page > 1 ? "&page=" + page : "")));
    const { directory, query } = data ?? {};
    if (directory?.status !== "ok" || !Array.isArray(directory.events) || query?.autocompleteFilter !== "Spain" ||
        directory.pageInfo?.page !== page) throw new Error("tedx: missing Spain results");
    const events = directory.events.filter((e) => inSpain(e?.venue?.countryName) && !e.isPast && /^\d+$/.test(e.id) &&
      e.title && Number.isFinite(Date.parse(e.beginAt))).map(record);
    return { events, more: directory.pageInfo.hasNextPage };
  });
  return enrich(result, async (event) => {
    const detail = props(await http.text(event.url))?.detail;
    const e = detail?.event;
    if (detail?.degraded || String(e?.id) !== event.source_id || !e.title || !inSpain(e.venue?.countryName) ||
        !Number.isFinite(Date.parse(e.beginAt)))
      throw new Error("tedx: event detail unavailable");
    Object.assign(event, record(e));
  });
}
