// Academic conferences held in Spain, from three open lists of paper deadlines
// kept on GitHub: ccfddl (MIT), venue-radar (MIT) and conference-radar, which
// publishes a free static API. Each entry links to the conference's own site.
// The first two are YAML written by hand, but always one field per line, so
// the few fields needed are read directly.
import { cityIn, dayOf } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { span } from "./congresses.mjs";

/** One field of an entry, with the lines it is folded over. */
export function field(block, key) {
  const [, , value] = block.match(new RegExp(`^( *(?:- )?)${key}: *(.*(?:\\n {4,}(?!- |[\\w-]+:).*)*)$`, "m")) ?? [];
  const text = value?.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return /^'.*'$/.test(text) ? text.slice(1, -1).replaceAll("''", "'") : text.replace(/^"(.*)"$/, "$1");
}

const entries = (yaml, key) => yaml.split(new RegExp(`^(?=- "?${key}"?:)`, "m")).filter(entry => entry.startsWith("- "));
// Societies whose address stays on another edition, or no longer looks after its pages.
const EDITIONS = /^https?:\/\/(?:www\.)?(persuasivetech\.org|teemconference\.eu)\/?$/;
const inSpain = place => /\b(Spain|Espa[nñ]a)\b/i.test(place ?? "");
const lastDeadline = (block, today) => [...block.matchAll(/^\s*(?:- )?(?:deadline:.*|"20.*)$/gm)]
  .flatMap(([line]) => line.match(/20\d\d-\d\d-\d\d/g) ?? []).filter(day => day >= today).sort().at(-1) ?? null;

function record({ name, about, year, link, dates, place, deadline }) {
  // "Euskalduna Bilbao Convention Centre, Bilbao, Spain" starts with the venue.
  const city = cityIn(place) ?? place.split(",")[0].replace(/\s*\(.*/, "").trim();
  if (!name || !dates || !/^https?:/.test(link ?? "") || !city || inSpain(city)) return null;
  link = link.replace(EDITIONS, `https://${year}.$1/`);
  // Until its day is set, a workshop is listed with the whole week of the
  // conference it belongs to.
  if (/workshop/i.test(`${name} ${about}`) && (new Date(dates[1]) - new Date(dates[0])) / 864e5 > 3) return null;
  const short = name.replace(/\s*20\d\d$/, "");
  return { source:"research", source_id:`${short.toLowerCase().replace(/[^a-z0-9]/g, "")}|${dates[0]}`, title:`${short} ${year}${about && about !== short ? ` · ${about}` : ""}`,
    url:link, start:dates[0], end:dates[1], city, place_text:place, country:"ES", keywords:"investigación call for papers",
    cfp_url:deadline ? link : null, cfp_end:deadline, trusted:true, fallback_type:"conference" };
}
const upcoming = today => event => event && event.end >= today;

/** ccfddl: one entry per series, one nested block per edition. */
export function ccfddl(yaml, today) {
  return entries(yaml, "title").flatMap(series => series.split(/^(?= *- year:)/m).slice(1).filter(edition => inSpain(field(edition, "place"))).map(edition => record({
    name:field(series, "title"), about:field(series, "description"), year:field(edition, "year"), link:field(edition, "link"),
    dates:span(field(edition, "date") ?? ""), place:field(edition, "place"), deadline:lastDeadline(edition, today),
  }))).filter(upcoming(today));
}

/** venue-radar covers neuroscience too: the topics must include computing. */
export function venueRadar(yaml, today) {
  return entries(yaml, "id").filter(entry => inSpain(field(entry, "location")) && field(entry, "mode") !== "virtual"
    && /learning|data|language|vision|robot|artificial|agents|software|retrieval/i.test(entry.match(/^ *topics:\n((?: *- .*\n)+)/m)?.[1] ?? "")).map(entry => {
    const start = field(entry, "conference_start"), end = field(entry, "conference_end");
    return record({ name:field(entry, "short_title"), about:field(entry, "title"), year:field(entry, "year"), link:field(entry, "website"),
      dates:/^20\d\d-\d\d-\d\d$/.test(start ?? "") ? [start, end ?? start] : null, place:field(entry, "location"), deadline:null });
  }).filter(upcoming(today));
}

/** conference-radar projects the dates it does not know from the year before,
 * and says so: only announced ones count. Left out: IARIA (and its DTR Society),
 * which files some twenty conferences under one same week, ICCBDC, whose own
 * site gives other dates, CERC and ENTER, whose sites did not confirm theirs in
 * December 2026, JCIS, a part of SISTEDES, and the sessions inside another one. */
const LEFT_OUT = /\/\/(www\.)?((iaria|dtrsociety|iccbdc)\.org|cerc-conf\.eu|ifitt\.net|sistedes2027\.spilab\.es)\//;
export function conferenceRadar(json, today) {
  if (!Array.isArray(json?.venues)) throw new Error("Missing conference-radar list");
  return json.venues.filter(({ full_name, conference:next, website }) => next?.start && next.estimated === false && inSpain(next.location)
    && !LEFT_OUT.test(`${website}/`) && !/special session/i.test(full_name))
    .map(({ name, full_name, conference:next, website, next:round }) => record({ name, about:full_name, year:next.start.slice(0, 4), link:website,
      dates:[next.start, next.end ?? next.start], place:next.location, deadline:round?.submission && !round.estimated && round.submission >= today && round.submission < next.start ? round.submission : null }))
    .filter(upcoming(today));
}

/** A workshop held within the days and city of a listed conference is a room of
 * that conference, with its registration: CAiSE alone would bring six. So is a
 * session whose only page hangs from the conference's own (".../PDP2027/hpcms.html"). */
const folder = ({ title }) => `/${title.match(/(\S+ 20\d\d)\b/)?.[1].replace(" ", "")}/`.toLowerCase();
export const standalone = events => events.filter(e => !events.some(host => host !== e && !/workshop/i.test(host.title) &&
  host.city === e.city && host.start <= e.start && host.end >= e.end && (/workshop/i.test(e.title) || e.url.toLowerCase().includes(folder(host)))));

export const LISTS = [
  ["https://ccfddl.com/conference/allconf.yml", ccfddl, /^- title: /m],
  ["https://raw.githubusercontent.com/gon-uri/venue-radar/main/data/conferences.yml", venueRadar, /^- id: /m],
  ["https://conference-radar.github.io/api/v1/venues.json", conferenceRadar],
];

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const result = await collect("research", LISTS, async ([url, parse, entry], add) => {
    if (!entry) return add(parse(await http.json(url), today));
    const yaml = await http.text(url);
    if (!entry.test(yaml)) throw new Error(`Missing ${new URL(url).host} conference list`);
    add(parse(yaml, today));
  }, { separateHosts:true });
  return Array.isArray(result) ? standalone(result) : { ...result, records:standalone(result.records) };
}
