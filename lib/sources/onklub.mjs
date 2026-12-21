// ONKLUB's event list also links to older editions and recruiting events.
// Only fetch its own hackathon pages, which carry schema.org Event data.
import { CITIES, norm } from "../classify.mjs";
import { collect, inSpain } from "../coverage.mjs";
import { jsonLd } from "../http.mjs";

const INDEX = "https://onklub.com/eventos";
const HACKATHON = /\bhacka(?:th|t)[oó]n\b/i;
const cities = ["Madrid", "Murcia", ...Object.values(CITIES).flatMap((names) => names.split(/,\s*|\//))];

export async function crawl(http) {
  const list = jsonLd(await http.text(INDEX)).find((item) => item["@type"] === "ItemList");
  if (!Array.isArray(list?.itemListElement)) throw new Error("onklub: missing event list");
  const urls = list.itemListElement.filter((e) => HACKATHON.test(e?.name) &&
    /^https:\/\/onklub\.com\/eventos\/[\w-]+$/.test(e.url)).map((e) => e.url);
  if (!urls.length) return [];
  return collect("onklub", urls, async (url, add) => {
    const e = jsonLd(await http.text(url)).find((item) => item["@type"] === "Event" && item.url === url);
    if (!e?.startDate) throw new Error("onklub: missing event data");
    const address = e.location?.address;
    // Some venues are only named (the Madrid edition, for instance).
    // Its title ends with the city and the year.
    const title = norm(e.name).replace(/\s+20\d\d$/, "");
    const city = address?.addressLocality ?? cities.find((name) => title.endsWith(" " + norm(name)));
    const spanish = address?.addressCountry ? inSpain(address.addressCountry) :
      cities.some((name) => norm(name) === norm(city));
    if (!spanish || !HACKATHON.test(e.name) || /Event(?:Cancelled|Postponed)$/.test(e.eventStatus)) return add([]);
    // The offers.url path can return 404. The public event page carries
    // the current sign-up instructions and stays available between editions.
    add([{
      source: "onklub", source_id: url, url, title: e.name, start: e.startDate, end: e.endDate,
      city, venue: e.location?.name, address: address?.streetAddress, organizer: "ONKLUB",
      description: e.description, online: /\/OnlineEventAttendanceMode$/.test(e.eventAttendanceMode),
      price_min: e.offers?.price, currency: e.offers?.priceCurrency, fallback_type: "hackathon", trusted: true,
    }]);
  });
}
