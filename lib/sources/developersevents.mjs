// developers.events (github.com/scraly/developers-conferences-agenda): a
// community-kept list of developer conferences worldwide, with calls for
// papers. Where the Spanish community conferences are, big and small.
const FEED = "https://developers.events/all-events.json";
// A year-round call for speakers, listed on a day on which nothing is held.
const OPEN_CALL = /^(?:Eventos Albacete|Arcasiles Community Talks)\b/;
// A short link of Eventbrite that now opens its home page.
const MOVED = new Map([["https://globalpowerplatformbootcamp2027alicante.eventbrite.es",
  "https://www.eventbrite.es/e/global-power-platform-agent-bootcamp-2027-alicante-tickets-2003347099102"]]);
// Congresses sold from one template: the same page for every subject, and no venue.
export const TEMPLATE = /\/\/(?:www\.)?vividglobalsummits\.com\//;
/** One file with everything: what is not in it any more is not announced. */
export const complete = true;
const day = (ms) => (typeof ms === "number" ? new Date(ms).toISOString().slice(0, 10) : null);

export function parse(events) {
  return events.filter((e) => e.country === "Spain" && e.name && e.hyperlink && e.date?.length && e.status !== "canceled" && !OPEN_CALL.test(e.name) && !TEMPLATE.test(e.hyperlink)).map((e) => ({
    source: "developers.events", source_id: `${e.name}|${e.date[0]}`, title: e.name, url: MOVED.get(e.hyperlink) ?? e.hyperlink,
    start: day(e.date[0]), end: day(e.date.at(-1)), city: /online/i.test(e.city ?? "") ? null : e.city ?? null,
    venue: null, online: /online/i.test(e.location ?? ""), organizer: null, description: null,
    keywords: (e.tags ?? []).map((t) => t.value).join(" "), free: null, registration: null,
    cfp_url: e.cfp?.link ?? null, cfp_end: day(e.cfp?.untilDate) ?? null, fallback_type: "conference", trusted: true,
  }));
}
export const crawl = async (http) => parse(await http.json(FEED));
