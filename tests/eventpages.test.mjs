import { test } from "node:test";
import assert from "node:assert/strict";
import { completeFromPages, factsOf, linesOf, readPage, robotsFor } from "../lib/eventpages.mjs";

const clip = (s) => s?.slice(0, 800) ?? null;
const event = (over = {}) => ({ id: "a", title: "Curso de Kubernetes avanzado", url: "https://centro.example/cursos/1", date: "2027-02-10", start: "2027-02-10", end: null,
  description: null, topics: ["cloud"], keywords: ["kubernetes"], ...over });
const page = (text, facts = "") => `<html><head><title>Curso de Kubernetes avanzado</title></head><body><nav>Inicio</nav><h1>Curso de Kubernetes avanzado</h1>
  <h2>Descripción</h2><p>${text}</p>${facts}<footer>Aviso legal</footer></body></html>`;
const TEXT = "Aprende a desplegar y operar clústeres de Kubernetes en producción, con Helm y Terraform.";
const site = (pages, asked = []) => ({ asked, async text(url) {
  asked.push(url);
  const found = pages[url];
  if (found === undefined) throw Object.assign(new Error("status"), { status: 404 });
  if (typeof found === "number") throw Object.assign(new Error("status"), { status: found });
  return found;
} });
const today = "2027-01-10";

test("robots.txt: the group of our name before the common one, the longest rule, and the wait", () => {
  const rules = robotsFor("User-agent: *\nDisallow: /privado\nAllow: /privado/agenda\nCrawl-delay: 5\n\nUser-agent: events-index-bot\nDisallow: /solo-tu", "other/1.0");
  assert.deepEqual([rules.allows("/privado/x"), rules.allows("/privado/agenda/1"), rules.allows("/cursos"), rules.delay], [false, true, true, 5]);
  const ours = robotsFor("User-agent: *\nDisallow: /\n\nUser-agent: events-index-bot\nDisallow: /solo-tu", "events-index-bot/1.0");
  assert.deepEqual([ours.allows("/cursos"), ours.allows("/solo-tu/1")], [true, false]);
  assert.equal(robotsFor("").allows("/x"), true);
});

test("labelled facts, on one line or two, with their words", () => {
  const got = factsOf(linesOf("<dl><dt>Número de plazas</dt><dd>12</dd><dt>Horas totales</dt><dd>7,5</dd></dl><p>Nivel: Básico</p><p>Período de registro: 01/12/2026 - 20/01/2027</p><p>Plazas</p><p>consultar</p>"));
  assert.deepEqual([got.capacity, got.duration_hours, got.level, got.signup_until], [12, 7.5, "beginner", "2027-01-20"]);
  assert.equal(got.evidence.capacity, "Número de plazas: 12");
});

test("a page gives its description and nothing about its teachers", () => {
  const got = readPage(page(TEXT, "<h2>Perfil del docente</h2><p>Persona Inventada, con veinte años de experiencia en la nube</p><h2>Requisitos</h2><p>Conocimientos de Linux</p>"), event());
  assert.equal(got.description, TEXT);
  assert.doesNotMatch(JSON.stringify(got), /Inventada/);
  assert.equal(readPage("<h1>Página no encontrada</h1><p>Vuelve al inicio.</p>", event()), null, "a page about something else");
  assert.equal(readPage(page("x => { this.visible = false }, y así hasta llegar a sesenta caracteres de código"), event()).description, "");
  assert.equal(readPage(page(TEXT.replace("Aprende", "&lt;strong&gt;Aprende&lt;/strong&gt;")), event()).description, TEXT, "HTML published as text");
});

test("only bare events are read, once, and what they gave is carried", async () => {
  const http = site({ "https://centro.example/robots.txt": 404, "https://centro.example/cursos/1": page(TEXT, "<p>Número de plazas: 12</p>") });
  const events = [event(), event({ id: "b", url: "https://centro.example/cursos/2", description: "Una descripción que ya dice bastante de qué va el curso y para quién es." })];
  const report = await completeFromPages(events, http, { today, clip });
  assert.deepEqual([report.asked, report.useful, http.asked.length], [1, 1, 2]);
  assert.deepEqual([events[0].description, events[0].description_source, events[0].capacity, events[0].page_read], [TEXT, "page", 12, today]);
  assert.ok(events[0].keywords.includes("terraform"));
  const next = [event()], again = site({});
  await completeFromPages(next, again, { previous: events, today: "2027-01-11", clip });
  assert.deepEqual([again.asked, next[0].description, next[0].capacity, next[0].evidence.capacity], [[], TEXT, 12, "Número de plazas: 12"]);
});

test("a refusal ends the site's turn, and robots.txt is obeyed or, when it cannot be read, nothing is", async () => {
  const list = () => [1, 2, 3].map((n) => event({ id: String(n), url: "https://centro.example/cursos/" + n }));
  const refused = site({ "https://centro.example/robots.txt": "", "https://centro.example/cursos/1": 403 });
  await completeFromPages(list(), refused, { today, clip });
  assert.equal(refused.asked.length, 2);
  const closed = site({ "https://centro.example/robots.txt": "User-agent: *\nDisallow: /cursos" });
  await completeFromPages(list(), closed, { today, clip });
  assert.equal(closed.asked.length, 1);
  const broken = site({ "https://centro.example/robots.txt": 500 });
  await completeFromPages(list(), broken, { today, clip });
  assert.equal(broken.asked.length, 1);
  const eventbrite = site({});
  await completeFromPages([event({ url: "https://www.eventbrite.es/e/curso-1" })], eventbrite, { today, clip });
  assert.deepEqual(eventbrite.asked, []);
});

test("a text that a site repeats under unrelated events is the site's, not theirs", async () => {
  const titles = ["Curso de Kubernetes avanzado", "Jornada sobre robótica industrial", "Charla de accesibilidad"], pages = { "https://centro.example/robots.txt": "" };
  const events = titles.map((title, i) => event({ id: String(i), title, url: "https://centro.example/cursos/" + i }));
  events.forEach((e) => { pages[e.url] = `<h1>${e.title}</h1><h2>Descripción</h2><p>Somos el centro de formación tecnológica de referencia en toda la comarca desde 1998.</p>`; });
  await completeFromPages(events, site(pages), { today, clip });
  assert.deepEqual(events.map((e) => e.description), [null, null, null]);
});

test("a newsletter box and the latest news of a site are not the description", () => {
  const page = `<title>Jornada d'agents</title><h1>Jornada d'agents</h1><p>Introdueix la teva adreça de correu electrònic per rebre totes les informacions sobre la Cambra i les seves activitats.</p>
    <p>La Cambra rep el president i retira la pancarta amb el lema que el ple havia acordat que no treuria fa gairebé nou anys ... Read More &amp;rArr;</p>`;
  assert.equal(readPage(page, { title: "Jornada d'agents", url: "https://example.org/e/jornada" }).description, "");
});

test("a page that still tells another edition does not describe this one", () => {
  const event = { title: "SAGA Game Fest", url: "https://example.org/", start: "2027-10-15T00:00:00+02:00", end: "2027-10-17T00:00:00+02:00" };
  const page = (text) => `<title>SAGA Game Fest</title><meta name="description" content="${text}"><h1>SAGA Game Fest</h1>`;
  const about = (text, over) => readPage(page(text), { ...event, ...over }).description;
  for (const text of ["The largest SAGA Game Fest fair, held in Barcelona on the 9th, 10th, and 11th of October at Fira Barcelona.", "El festival SAGA Game Fest celebra su 12ª edición el 16 de octubre de 2026 en Barcelona."])
    assert.equal(about(text), "", text);
  for (const text of ["The largest SAGA Game Fest fair, held in Barcelona on the 15th, 16th and 17th of October at Fira Barcelona.", "El festival SAGA Game Fest, con inscripción abierta hasta el 1 de septiembre, reúne a estudios y jugadores.",
    "El festival SAGA Game Fest es el punto de partida de la semana del videojuego, del 18 al 24 de octubre."]) assert.equal(about(text), text);
});

test("events of one site that share its slogan keep what each page says of its own", async () => {
  const slogan = "The flagship conference brings together adopters and technologists from leading open source communities in Barcelona.";
  const own = (name) => `${name}Con is designed to foster collaboration, discussion and knowledge sharing on the ${name} project and its tools.`;
  const names = ["Argo", "Fluxion", "Cilium"], events = names.map((name) => ({ id: name, title: `${name}Con Europe`, url: `https://example.org/europe/${name}`, start: "2027-03-15", date: "2027-03-15", topics: [], keywords: [], source: "agendas" }));
  const text = async (url) => { const name = names.find((n) => url.endsWith(n)); if (!name) throw Object.assign(new Error("none"), { status: 404 });
    return `<title>${name}Con | Conference Europe</title><meta name="description" content="${slogan.replace("The", `Europe ${"The"}`)}"><h1>${name}Con | Conference Europe</h1><script type="application/ld+json">{"@type":"Event","description":"${own(name).slice(0, 80)}..."}</script><p>${own(name)}</p><p>Your company can become a sponsor of this event: signed contracts must be received by January.</p>`; };
  await completeFromPages(events, { text }, { today, clip });
  assert.deepEqual(events.map((e) => e.description), names.map(own));
});
