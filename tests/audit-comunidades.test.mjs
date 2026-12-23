import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as brands from "../lib/sources/brandagendas.mjs";
import * as bevy from "../lib/sources/bevypages.mjs";
import * as saraos from "../lib/sources/saraos.mjs";
import * as gancio from "../lib/sources/gancio.mjs";
import * as vtools from "../lib/sources/vtools.mjs";
import * as lumaExtra from "../lib/sources/lumaextra.mjs";
import * as meetupExtra from "../lib/sources/meetupextra.mjs";
import * as telegramExtra from "../lib/sources/telegramextra.mjs";
import { parse as lumaParse } from "../lib/sources/luma.mjs";
import { AGENT } from "../lib/polite.mjs";
import { normalize } from "../scripts/events.mjs";
import { platformCommunities } from "../lib/socials.mjs";

const NOW = new Date("2026-12-23T12:00:00Z");
const RECURRING = readFileSync(new URL("../lib/sources/communities.mjs", import.meta.url), "utf8");
const fixture = (name) => readFileSync(new URL(`./fixtures/audit-comunidades/${name}`, import.meta.url), "utf8");
/** Answers from a table of [pattern, body]; anything else is a 404. Notes the user agents. */
function web(routes) {
  const seen = [], agents = new Set();
  const text = async (url, headers = {}) => {
    seen.push(url); agents.add(headers["user-agent"]);
    const route = routes.find(([pattern]) => (typeof pattern === "string" ? url === pattern : pattern.test(url)));
    if (!route) throw Object.assign(new Error(`404 ${url}`), { status: 404 });
    return route[1];
  };
  return { seen, agents, text, json: async (url, headers) => JSON.parse(await text(url, headers)) };
}

test("Odoo: lista de España y fichas con sede", async () => {
  const http = web([[/\/event\?date/, fixture("odoo-list.html")], [/contabilidad/, fixture("odoo-academy.html")], [/vigo/, fixture("odoo-show.html")]]);
  const events = (await brands.odoo(http)).map((event) => normalize(event));
  assert.deepEqual(events.map((e) => [e.title, e.date, e.city, e.type, e.registration]), [
    ["Odoo · Business Show Vigo", "2027-01-28", "Vigo", "event", "open"]]);
  assert.match(http.seen[0], /country=67/);
  assert.deepEqual([...http.agents], [AGENT]);
  assert.throws(() => brands.odooLinks("<html></html>"), /Missing Odoo/);
  const technical = brands.odooEvent(fixture("odoo-academy.html").replaceAll("Contabilidad", "Desarrollo técnico"));
  assert.deepEqual([technical.title, technical.fallback_type], ["Odoo · Desarrollo técnico", "workshop"]);
});

test("Global AI Community: solo España, y en línea solo si el capítulo es español", async () => {
  const http = web([[/\/events$/, fixture("globalai-events.html")], [/\/chapters\/$/, fixture("globalai-chapters.html")]]);
  assert.deepEqual(brands.globalaiChapters(fixture("globalai-chapters.html")), ["Global AI A Coruña", "Global AI Valencia"]);
  const events = (await brands.globalaiCrawl(http)).map((event) => normalize(event));
  assert.deepEqual(events.map((e) => [e.title, e.start.slice(0, 16), e.city, e.online]), [
    ["Ignite //localhost - Valencia", "2027-02-05T17:00", "Valencia", false], ["Ignite //localhost - Córdoba", "2027-02-11T17:00", "Córdoba", false],
    ["Evaluación de Soluciones de IAGen", "2026-12-23T17:00", null, true]]);
  const partial = await brands.globalaiCrawl(web([[/\/events$/, fixture("globalai-events.html")]]));
  assert.equal(partial.records.length, 2);
  assert.match(partial.warning, /chapters failed/);
  assert.throws(() => brands.globalai("<html></html>"), /Missing Global AI/);
});

test("Open Community Groups: hora, sede y grupo", () => {
  const events = brands.ocg(fixture("ocgroups-events.html"));
  assert.equal(events.length, 1);
  const event = normalize(events[0]);
  assert.deepEqual([event.start, event.city, event.venue, event.organizer, event.url], ["2027-03-15T15:00:00+01:00", "Barcelona", "Dynatrace SLU",
    "OSPOlogy Europe", "https://ocgroups.dev/todo/group/6jf76jt/event/tk4bf6z"]);
  assert.throws(() => brands.ocg("<html></html>"), /Missing Open Community/);
});

test("AI Tinkerers, Runroom e Itnig", () => {
  const [demo] = brands.tinkerers(fixture("aitinkerers-valencia.html"));
  assert.deepEqual([demo.start, demo.city, demo.venue, demo.organizer], ["2027-01-14T18:00:00+01:00", "València", "GoHub Ventures", "AI Tinkerers - Valencia"]);
  // Runroom writes noon for a day without a time: the day alone is kept.
  const kata = normalize(brands.runroom(fixture("runroom-event.html"))[0]);
  assert.deepEqual([kata.start, kata.city, kata.type], ["2027-01-13", "Barcelona", "workshop"]);
  const [talk, ...rest] = brands.itnig(fixture("itnig-events.html"), NOW).map((event) => normalize(event));
  assert.equal(rest.length, 0);
  assert.deepEqual([talk.start, talk.city, talk.venue], ["2027-01-28T18:15:00+01:00", "Barcelona", "Itnig Café"]);
  assert.throws(() => brands.itnig("<html></html>", NOW), /Missing Itnig/);
});

test("schema.org: fuera de España no entra y el anfitrión no se guarda", () => {
  const item = { "@type": "Event", name: "Meetup", startDate: "2027-01-04T17:00:00+01:00", url: "https://example.com/e",
    organizer: { "@type": "Person", name: "Nombre Apellido" }, location: { "@type": "Place", name: "Sala", address: { addressLocality: "Lyon", addressCountry: "FR" } } };
  assert.equal(brands.fromLd(item), null);
  item.location.address = { addressLocality: "Sevilla", addressCountry: "ES" };
  assert.equal(brands.fromLd(item).organizer, null);
});

test("Gancio: solo tecnología, y hacker.convoca.la exige municipio español", () => {
  const [sobtec, ...rest] = gancio.parse(JSON.parse(fixture("gancio-bcn.json")), "bcn.convoca.la");
  assert.equal(rest.length, 0);
  const event = normalize(sobtec);
  assert.deepEqual([event.title, event.date, event.city, event.type], ["Sobtec 2027: IX Congrés de Sobirania Tecnològica", "2027-02-27", "Barcelona", "conference"]);
  assert.deepEqual(gancio.parse(JSON.parse(fixture("gancio-hacker.json")), "hacker.convoca.la").map((e) => [e.title, e.city]), [["Hacklab Iruñerria", "Pamplona"]]);
  assert.throws(() => gancio.parse({}, "bcn.convoca.la"), /Missing Gancio/);
});

test("Bevy sin su API: capítulos, mapas del sitio y fichas", async () => {
  const places = bevy.chapters(fixture("bevy-chapters.html"));
  assert.deepEqual([...places].map(([slug, { city }]) => [slug, city]), [["seville", "Seville"], ["zaragoza", "Zaragoza"]]);
  assert.deepEqual(bevy.sitemaps(fixture("bevy-sitemap.xml"), "2026-12-23").map((url) => url.match(/20\d\d-\d\d/)[0]), ["2026-12", "2027-02"]);
  const found = bevy.links(fixture("bevy-events.xml"), [...places.keys()]);
  assert.equal(found.length, 1);
  assert.match(found[0], /atlassian-seville-presents/);
  // The page says "US" because the host typed the address by hand.
  const event = normalize(bevy.parse(fixture("bevy-event.html"), "ace.atlassian.com", places));
  assert.deepEqual([event.start, event.city, event.region, event.organizer], ["2027-02-18T14:00:00+01:00", "Sevilla", "AN", "Atlassian Community Events Seville"]);
  assert.deepEqual([...platformCommunities([event]).values()].map((c) => c.url), ["https://ace.atlassian.com/seville/"]);
  assert.doesNotMatch(JSON.stringify(event), /Nombre Apellido/);
  assert.throws(() => bevy.chapters("<html></html>"), /Missing Bevy chapter list/);
  assert.throws(() => bevy.parse("<html></html>", "ace.atlassian.com"), /Missing Bevy event/);
});

test("Bevy nunca pide /api/", async () => {
  const http = web([[/\/chapters\/$/, "[" + JSON.stringify({ url: "https://x.example/lyon/", city: "Lyon", city_name: "Lyon", country: "France" }).replace(/":/g, '": ').replace(/,"/g, ', "') + "]"]]);
  assert.deepEqual(await bevy.crawl(http, NOW), []);
  assert.ok(http.seen.length && http.seen.every((url) => !url.includes("/api/")));
  assert.deepEqual([...http.agents], [AGENT]);
});

test("Bevy avisa si un sitio se queda sin las citas que tenía", async () => {
  const chapter = "[" + JSON.stringify({ url: "https://x.example/zaragoza/", city: "Zaragoza", city_name: "Zaragoza", country: "Spain" }).replace(/":/g, '": ').replace(/,"/g, ', "') + "]";
  const http = web([[/\/chapters\/$/, chapter], [/sitemap/, "<sitemapindex></sitemapindex>"]]);
  const had = ["a", "b"].map((id) => ({ source: "bevy", date: "2027-02-20", url: `https://gdg.community.dev/events/details/${id}/` }));
  assert.match((await bevy.crawl(http, NOW, { events: had })).warning, /gdg\.community\.dev lists none of the 2 events it had/);
  assert.deepEqual(await bevy.crawl(http, NOW, { events: [] }), []);
  assert.throws(() => bevy.links("<urlset></urlset>", ["zaragoza"]), /Missing Bevy event sitemap/);
});

test("IEEE vTools: España por país o por sección, sin reuniones internas", async () => {
  const http = web([[/vtools/, fixture("vtools.json")]]);
  const [event, ...rest] = (await vtools.crawl(http, NOW)).map((raw) => normalize(raw));
  assert.equal(rest.length, 0);
  assert.deepEqual([event.title.slice(0, 14), event.date, event.city, event.venue], ["5ª Jornada FP ", "2027-02-18", "Madrid", "IES Virgen de la Paloma"]);
  assert.equal(http.seen.length, 1);
  assert.throws(() => vtools.parse({}), /Missing IEEE/);
});

test("Luma: una cita por Zoom también es en línea", async () => {
  const payload = { entries: [{ event: { api_id: "evt-1", url: "abcd1234", name: "FinOps en acción: optimización de costes en AWS", start_at: "2027-02-18T16:00:00.000Z",
    end_at: "2027-02-18T17:00:00.000Z", timezone: "Europe/Madrid", location_type: "zoom", visibility: "public" }, ticket_info: { is_free: true } }], has_more: false };
  assert.equal(lumaParse(payload, false)[0].online, true);
  assert.equal(new Set(lumaExtra.CALENDARS.map(([id]) => id)).size, lumaExtra.CALENDARS.length);
  const http = web([[/get-items/, JSON.stringify(payload)]]);
  const events = await lumaExtra.crawl(http);
  assert.equal((events.records ?? events).length, 1);
  assert.deepEqual([...http.agents], [AGENT]);
});

test("Telegram: los canales de más se leen como los del directorio", async () => {
  const post = `<div class="tgme_widget_message_wrap"><div data-post="euskalhack/792"><div class="tgme_widget_message_text js-message_text" dir="auto">EuskalHack Security Congress X: congreso de ciberseguridad los días 18 y 19 de junio de 2027 en Donostia. Inscripción en https://example.com</div><time datetime="2026-11-02T10:00:00+00:00"></time></div></div>`;
  const events = await telegramExtra.crawl(web([[/euskalhack/, post], [/t\.me/, post.replaceAll("2027", "2025").replace("792", "1")]]), NOW);
  const list = (events.records ?? events).filter((e) => e.source_id === "euskalhack/792").map((raw) => normalize(raw));
  assert.deepEqual(list.map((e) => [e.date, e.city]), [["2027-06-18", "San Sebastián"]]);
});

test("Meetup: grupos de más, la mitad cada día", async () => {
  const both = [NOW, new Date(+NOW + 86_400_000)].map((day) => meetupExtra.today(day));
  assert.deepEqual(both.flat().sort(), [...meetupExtra.GROUPS].sort());
  assert.equal(new Set(meetupExtra.GROUPS).size, meetupExtra.GROUPS.length);
  const repeated = meetupExtra.GROUPS.filter((name) => RECURRING.includes(`"${name}"`));
  assert.deepEqual(repeated, []);
  const page = (group, title) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: {
    "Group:1": { name: group, city: "València", country: "es", timezone: "Europe/Madrid" },
    "Event:1": { id: group + title, title, dateTime: "2027-01-19T19:30:00+01:00", eventUrl: `https://www.meetup.com/${group}/events/1/`, eventType: "PHYSICAL", status: "ACTIVE", group: { __ref: "Group:1" } },
  } } } })}</script>`;
  const nomads = "valencia-digitalnomads-club", day = both.findIndex((names) => names.includes(nomads));
  const http = web([[`https://www.meetup.com/${nomads}/events/`, page(nomads, "Wednesday Speed Friending")], [/meetup\.com/, page("grupo", "Noche de Python")]]);
  const events = await meetupExtra.crawl(http, [NOW, new Date(+NOW + 86_400_000)][day]);
  assert.deepEqual((events.records ?? events).map((raw) => normalize(raw)).map((e) => [e.title, e.date, e.city]), [["Noche de Python", "2027-01-19", "Valencia"]]);
  assert.equal(http.seen.length, both[day].length);
  assert.deepEqual([...http.agents], [AGENT]);
});

test("Saraos: también las comunidades del directorio, y sin él se queda en las de la portada", async () => {
  const page = (slug) => `<h1>${slug}</h1><svg class="lucide-map-pin"></svg><p>Gijón</p><a class="x" href="/@${slug}/events/uno"><p><time dateTime="2027-02-03T18:00:00Z">3 feb</time></p><p>Charla de ${slug}</p></a>`;
  const directory = [{ status: "active", communityUrl: "https://saraos.tech/@asc" }, { status: "active", urls: [{ url: "https://saraos.tech/%40otra/events" }] }, { status: "inactive", communityUrl: "https://saraos.tech/@cerrada" }];
  const http = (down) => ({
    text: async (url) => url === "https://saraos.tech" ? '<a href="/@asc">ASC</a>' : page(decodeURIComponent(url).match(/@([a-z]+)/)[1]),
    json: async () => { if (down) throw new Error("HTTP 503"); return directory; },
  });
  assert.deepEqual((await saraos.crawl(http(false))).map((e) => e.source_id), ["/@asc/events/uno", "/@otra/events/uno"]);
  const partial = await saraos.crawl(http(true));
  assert.deepEqual(partial.records.map((e) => e.source_id), ["/@asc/events/uno"]);
  assert.match(partial.warning, /directory not read/);
});
