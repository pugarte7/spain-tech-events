// What a person corrected on the organisers' pages stays corrected while the lists repeat the mistake.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offTopic } from "../lib/classify.mjs";
import { SITES } from "../lib/sources/agendas.mjs";
import { parse as devevents } from "../lib/sources/devevents.mjs";
import { parse as developers } from "../lib/sources/developersevents.mjs";
import * as eventbrite from "../lib/sources/eventbrite.mjs";
import { keepsTalk, picahack, sessions } from "../lib/sources/chapters.mjs";
import * as hackbarna from "../lib/sources/hackbarna.mjs";
import { SOURCES } from "../lib/sources/index.mjs";
import * as sarao from "../lib/sources/sarao.mjs";
import { build } from "../scripts/events.mjs";

const NOW = new Date("2026-12-28T06:00:00Z");
const http = { text:async () => { throw new Error("503"); }, json:async () => { throw new Error("503"); } };
const run = (sources, previous) => build({ now:NOW, http, directory:[], previous, sources });
const listed = (source, id, title, start, more = {}) => ({ source, source_id:id, title, start, url:`https://${source}.test/${id}`, trusted:true, ...more });

test("a party and a meetup that is online leave HackBarna's list, also from an earlier day", async () => {
  const rows = ["SideQuest • EOY Celebration @ MotorOil", "EOY Celebration @ MotorOil", "Speed Networking, Find Your Next Collaborator/Mentor/Friend for Woman in Tech", "SideQuest: hack your agent"]
    .map((title, i) => listed("hackbarna", i, title, "2027-01-06T17:00:00+01:00", { city:"Barcelona", fallback_type:"meetup" }));
  const { keepsEvent, ...before } = { ...hackbarna, crawl:async () => rows };
  const old = await run({ hackbarna:before });
  assert.equal(old.count, 4);
  for (const crawl of [async () => rows, async () => { throw new Error("503"); }])
    assert.deepEqual((await run({ hackbarna:{ ...hackbarna, crawl } }, old)).events.map((e) => e.title), ["SideQuest: hack your agent"]);
});

test("Sarao: an evening that Meetup has called off is out, and the jam starts when its tickets say", async () => {
  const evento = (ficha, inicio, inscripcion) => ({ ficha:`https://saraoia.com/evento/${ficha}`, titulo:"Game jam de IA", ciudad:"Barcelona", inicio, inscripcion });
  const eventos = [evento("a", "2027-01-06T19:00:00+01:00", "https://www.meetup.com/the-vcc/events/316677517"), evento("b", "2027-01-20T19:00:00+01:00", "https://www.meetup.com/the-vcc/events/1"),
    evento("2027-01-29-ggj27-game-jam-bcn-upc-27", "2027-01-29T17:00:00+01:00", "https://entradium.com/events/game-jam-bcn-2027")];
  const { events } = await run({ sarao:{ ...sarao, crawl:async () => sarao.parse({ eventos }) } });
  assert.deepEqual(events.map((e) => e.start), ["2027-01-20T19:00:00+01:00", "2027-01-29T16:00:00+01:00"]);
});

test("wellbeing, chemistry and property are not tech, whoever lists them", () => {
  for (const title of ["CUIDAR DE LOS DEMÁS SIN OLVIDARTE DE TI", "International Conference on Catalysis, Chemical Science and Technology",
    "De Emprendedor a Empresario inmobiliario!", "Taller: Escribir para Sanar. Viaje al centro de ti mismo."])
    assert.equal(eventbrite.keepsEvent({ title, url:"https://www.eventbrite.es/e/x-1" }), false, title);
  assert.ok(offTopic("Burn It Down · Year-End Somatic Burn with Samantha Jameson"));
});

test("a club night, beers for people who like space and other evenings without technology stay out, also from an earlier day", async () => {
  const city = "Barcelona", start = "2027-01-22T16:00:00+01:00";
  const club = { city, start:"2027-01-20T23:59:00+01:00", end:"2027-01-21T05:00:00+01:00", venue:"DISCO CITY HALL BARCELONA l OFFICIAL MUSIC CLUB", trusted:false,
    description:"Valak all night long en SECRET ROOM: reggaeton y latin tech. Entrada gratuita hasta la 01:00 h." };
  const group = "Product, Design & Technology Networking Group";
  const lists = {
    list:[listed("list", "1", "VALAK | Reggaeton & Latin Tech | City Hall Barcelona", club.start, club),
      listed("list", "2", "VALAK | Tech Session | City Hall Barcelona", club.start, club),
      listed("list", "3", "Sesión formativa para startups", "2027-01-20T16:00:00+01:00", { city:"Valencia", description:"Para emprendedores y startups que quieran más conocimiento y contexto sobre la oportunidad de tener al sector público como cliente" }),
      listed("list", "4", "Empatía desde la cibernética", "2027-02-02T10:30:00+01:00", { city:"Alicante", description:"Vivimos rodeados de sistemas, conexiones e intercambios de información. ¿Podemos aprender de todo ello para relacionarnos mejor?" }),
      listed("list", "5", "Hack Night Barcelona", club.start, { ...club, description:"Hackathon de IA de una noche." }),
      listed("list", "6", "Jornada de ciberseguridad", "2027-01-21T00:00:00+01:00", { city, end:"2027-01-21T23:59:00+01:00" }),
      listed("list", "7", "AI agents with Python", "2027-01-21T23:00:00+01:00", { online:true, end:"2027-01-22T00:30:00+01:00" })],
    hackbarna:[listed("hackbarna", "1", "Huma World Tour (Barcelona)", start, { city, organizer:"Humalike", description:"by Humalike" }),
      listed("hackbarna", "2", "[crea] #16 🎉", start, { city, organizer:"crea" }), listed("hackbarna", "3", "Crea una app con IA", start, { city })],
    luma:[listed("luma", "1", "[crea] #17 🎉", "2027-02-19T16:00:00+01:00", { city, description:"Whether you're developing a website, experimenting with ML or building a compiler from scratch." }),
      ...["Beer & Business Networking #3", "Beer & Business Networking #4", "Tech and beers v2 (MALAGA)"].map((title, i) => listed("luma", `b${i}`, title, `2027-02-0${i + 4}T19:30:00+01:00`, { city:"Valencia", organizer:"Startup Grind Valencia" }))],
    acelerapyme:["Networking Granada", "Networking e inteligencia artificial para pymes"].map((title, i) => listed("acelerapyme", String(i), title, "2027-01-19T19:00:00+01:00", { city:"Granada", organizer:"OAP onTech Innovation Granada",
      description:"Networking: Durante la jornada de trabajo, las pymes participantes que se darán cita, podrán afianzar los contactos y ampliar información durante el desayuno de negocios." })),
    "meetup-groups":[listed("meetup", "1", "Space Friends Meetup", "2027-09-04T19:00:00+02:00", { city, organizer:group, trusted:false, description:"A free monthly meetup uniting space enthusiasts." }),
      listed("meetup", "2", "Space Tech Barcelona", "2027-09-05T19:00:00+02:00", { city, organizer:group, trusted:false })],
  };
  const stay = ["AI agents with Python", "Crea una app con IA", "Hack Night Barcelona", "Jornada de ciberseguridad", "Networking e inteligencia artificial para pymes", "Space Tech Barcelona", "Tech and beers v2 (MALAGA)"];
  const titles = (index) => index.events.map((e) => e.title).sort(), feeds = (crawl) => Object.fromEntries(Object.entries(lists).map(([name, rows]) => [name, { ...(name === "list" ? eventbrite : SOURCES[name]), crawl:crawl(rows) }]));
  const first = await run(feeds((rows) => async () => rows));
  assert.deepEqual(titles(first), stay);
  // The index of the day before the rule held them all, and no source answers.
  const [model] = first.events, old = Object.entries(lists).flatMap(([via, rows]) => rows.map(({ source_id, trusted, ...e }) =>
    ({ ...model, ...e, id:via + source_id, register_url:e.url, online:Boolean(e.online), via, source:e.source, date:e.start.slice(0, 10), type:/^Hack/.test(e.title) ? "hackathon" : "event" })));
  assert.deepEqual(titles(await run(feeds(() => async () => { throw new Error("503"); }), { version:3, events:old, communities:[], sources:{} })), stay);
});

test("a style of music is not technology, unless the title names some", () => {
  for (const title of ["Perreo & Latin Tech", "Afro House Rooftop"]) assert.ok(offTopic(title), title);
  for (const title of ["Compón reggaeton con inteligencia artificial", "Women in Tech Latin America", "Deep Tech Summit", "House of Code"]) assert.ok(!offTopic(title), title);
});

test("PicaHack: the programme says that a talk is about photography, its title does not", () => {
  const talk = (day, title) => ["BEGIN:VEVENT", `UID:${day}`, `SUMMARY:${title}`, "LOCATION:Oviedo", `DTSTART;TZID=Europe/Madrid:202701${day}T190000`, `DTEND;TZID=Europe/Madrid:202701${day}T203000`, "END:VEVENT"].join("\r\n");
  const said = (subject, day) => `<li>${subject}. Martes ${day} de enero de 2027 a las siete (19:00 h) en El Olivar (Calle Oscura, número 1/3 - Oviedo - Asturias)</li>`;
  const programme = sessions([said('Fediverso: "Redes sociales libres que hablan el mismo idioma"', 12), said('Cámaras fotográficas: "Fotografía digital sin tener (casi) un duro". Sesión 1: "Equipo fotográfico: qué elegir"', 19)].join(""), "https://www.picahack.org/ciclo.html");
  const talks = picahack(["BEGIN:VCALENDAR", talk(12, "PicaCharla Fediverso"), talk(19, "PicaCharla Fotos1"), "END:VCALENDAR"].join("\r\n"), programme);
  assert.deepEqual(talks.map((t) => [t.title, keepsTalk(t)]), [["PicaCharla Fediverso", true], ["PicaCharla Fotos1", false]]);
  assert.equal(keepsTalk({ description:"Cámaras fotográficas." }), false, "the calendar alone says it too");
  assert.equal(keepsTalk({ description:null }), true);
});

test("the organiser's registration link replaces the broken short link", () => {
  const [event] = developers([{ name:"Global Power Platform Bootcamp Alicante 2027", country:"Spain", city:"Alicante", date:[Date.parse("2027-02-20")],
    hyperlink:"https://globalpowerplatformbootcamp2027alicante.eventbrite.es" }]);
  assert.equal(event.url, "https://global-power-platform-bootcamp-alicante-2027.eventbrite.es");
});

test("a template congress under a shorter name and a course that calls itself workshops stay out", () => {
  const congress = (name) => `<script type="application/ld+json">${JSON.stringify({ "@type":"EducationEvent", name, url:"https://dev.events/conferences/x", startDate:"2027-03-08", location:{ address:{ addressLocality:"Barcelona" } } })}</script>`;
  assert.deepEqual(["Annual Global Summit on AI and ML", "Annual Global Summit on Artificial Intelligence and Machine Learning", "Global AI Summit"].map((name) => devevents(congress(name)).length), [0, 0, 1]);
  const { keep } = SITES.find((site) => site.host === "www.cein.es");
  assert.deepEqual(["WORKSHOPS STARTUPS IA: Cómo construir una empresa de IA escalable y defendible", "Jornada de inteligencia artificial"].map(keep), [false, true]);
});

test("price, places and link read by hand win over the lists that say otherwise", async () => {
  const at = (more) => ({ city:"Málaga", ...more });
  const feeds = { luma:{ crawl:async () => [listed("luma", "evt-rAQGEeG9iIBXDft", "[🌴 Startup Oasis] Innovation Café - Malaga!", "2027-01-15T10:00:00+01:00", at({ url:"https://luma.com/4g0tbw2b" }))] },
    "meetup-groups":{ crawl:async () => [listed("meetup", "1", "[🌴 Startup Oasis] Innovation Café - Malaga!", "2027-01-15T10:00:00+01:00", at({ free:true, registration:"open" }))] },
    agendas:{ crawl:async () => [listed("agendas", "3281", "Comfy’n’chill", "2027-02-09T18:00:00+01:00", { url:"https://canodrom.barcelona/es/agenda", city:"Barcelona", venue:"Canòdrom" })] },
    confwatch:{ crawl:async () => [listed("confwatch", "hackudc", "HackUDC 2027", "2027-02-26", { url:"https://hackudc.com/", end:"2027-02-28", city:"A Coruña", free:true })] } };
  const { events } = await run({ reviewed:SOURCES.reviewed, ...feeds }, await run(feeds));
  const [cafe, comfy, hack] = ["Startup Oasis", "Comfy", "HackUDC"].map((name) => events.find((e) => e.title.includes(name)));
  assert.deepEqual([cafe.free, cafe.price_min, cafe.currency], [false, 5, "EUR"]);
  assert.match(comfy.url, /meetings\/3282$/);
  assert.deepEqual([hack.free, hack.registration], [true, "full"]);
  assert.equal(events.filter((e) => /Startup Oasis|Comfy|HackUDC/.test(e.title)).length, 3, "one record each");
});

test("whoever links one evening of a Meetup group lists that evening, at the hour of its page and under its identifier", async () => {
  const page = "https://www.meetup.com/women/events/317618724/";
  const own = listed("meetup", "317618724", "Introduction to Claude Code", "2027-01-27T18:30:00+01:00", { url:page, city:"Barcelona" });
  const sources = { sarao:{ crawl:async () => [listed("sarao", "claude", "Introduction to Claude Code", "2027-01-27T18:00:00+01:00", { city:"Barcelona", register_url:page })] },
    "meetup-groups":{ crawl:async () => [own] }, "eventos.wiki":{ crawl:async () => [listed("eventos.wiki", "enero", "Women in Tech (enero)", "2027-01-27T18:30:00+01:00", { city:"Barcelona", register_url:page })] } };
  const before = await run({ "meetup-groups":sources["meetup-groups"] });
  assert.deepEqual((await run(sources, before)).events.map((e) => [e.id, e.start]), [[before.events[0].id, own.start]]);
  // Meetup does not answer: still one, and still the same.
  delete sources["meetup-groups"];
  assert.deepEqual((await run(sources, before)).events.map((e) => e.id), [before.events[0].id]);
});

test("a jam under two titles is one event while the jam's own site does not answer", async () => {
  const jam = "https://globalgamejam.org/jam-sites/2027/ggj27-42-urduliz-bizkaia", at = { city:"Urduliz", fallback_type:"hackathon" };
  const sarao = { crawl:async () => [listed("sarao", "jam", "GGJ27 - 42 Urduliz Bizkaia", "2027-01-29T17:00:00+01:00", at)] };
  const globalgamejam = { crawl:async () => [listed("globalgamejam", "jam", "GGJ27 - 42 Urduliz Bizkaia", "2027-01-29T17:00:00+01:00", { ...at, url:jam })] };
  const hackathonhub = { crawl:async () => [listed("hackathonhub", "jam", "Global Game Jam 2027 at 42 Urduliz Bizkaia", "2027-01-29", { ...at, register_url:jam })] };
  const before = await run({ sarao, globalgamejam });
  const { events } = await run({ sarao, globalgamejam:{ crawl:async () => { throw new Error("403"); } }, hackathonhub }, before);
  assert.deepEqual(events.map((e) => [e.id, e.title]), [[before.events[0].id, "GGJ27 - 42 Urduliz Bizkaia"]]);
});

test("an identifier that already led to another event goes on leading to it", async () => {
  const at = { city:"A Coruña", url:"https://datolada.test/" };
  const a = { crawl:async () => [listed("a", "1", "La Datolada 2027", "2027-04-23", { ...at, end:"2027-04-24" })] }, b = { crawl:async () => [listed("b", "2", "La Quinta Datolada 2027", "2027-04-24T09:00:00+02:00", at)] };
  const [[first], [second]] = await Promise.all([run({ a }), run({ b })].map(async (index) => (await index).events));
  const { events } = await run({ b }, { version:3, events:[{ ...first, also_ids:[second.id] }], communities:[], sources:{} });
  assert.deepEqual(events.map((e) => [e.id, e.also_ids]), [[first.id, [second.id]]]);
});

test("when two published listings turn out to be one event, both identifiers lead to it", async () => {
  const page = "https://www.meetup.com/women/events/317618724/", city = "Barcelona";
  const sarao = { crawl:async () => [listed("sarao", "claude", "Introduction to Claude Code", "2027-01-27T18:00:00+01:00", { city, register_url:page })] };
  const wiki = { crawl:async () => [listed("eventos.wiki", "enero", "Women in Tech (enero)", "2027-01-27T18:30:00+01:00", { city, register_url:page })] };
  const down = { crawl:async () => { throw new Error("403"); } };
  const apart = [...(await run({ sarao })).events, ...(await run({ "eventos.wiki":wiki })).events], ids = apart.map((e) => e.id).sort();
  for (const sources of [{ sarao, "eventos.wiki":wiki }, { sarao, "eventos.wiki":down }, { sarao:down, "eventos.wiki":down }]) {
    const { events } = await run(sources, { version:3, events:apart, communities:[], sources:{} });
    assert.deepEqual(events.map((e) => [e.id, ...(e.also_ids ?? [])].sort()), [ids]);
  }
});
