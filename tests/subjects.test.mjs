import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordsOf, relevance, topicsOf, typeOf, TOPIC_NAMES } from "../lib/classify.mjs";
import { tools } from "../api/mcp.js";
import { normalize } from "../scripts/events.mjs";
import { completeFromPages } from "../lib/eventpages.mjs";

test("the twelve topics people already filter by keep their names, and the new ones are filters too", () => {
  assert.deepEqual(TOPIC_NAMES.slice(0, 12), ["ai", "data", "web", "mobile", "cloud", "security", "blockchain", "product", "startups", "gamedev", "languages", "hardware"]);
  const offered = tools().find((t) => t.name === "find_events").inputSchema.properties.topic;
  for (const name of ["programming", "devops", "robotics", "education", "quantum"]) assert.match(JSON.stringify(offered), new RegExp(name));
});

test("keywords are technologies, products and certificates that the text names", () => {
  assert.deepEqual(keywordsOf("Vibe coding con Claude Code y MCP"), ["ai-agents", "claude", "mcp", "vibe-coding"]);
  for (const [text, id] of [["ISTQB Foundation Level", "istqb"], ["Administración de Red Hat", "red-hat"], ["Taller de WordPress", "wordpress"], ["Com configurar un agent d’IA", "ai"]])
    assert.ok(keywordsOf(text).includes(id), text);
  for (const [text, id] of [["Fuengirola Tech Meetup: English speaking", "english"], ["The Spark Salon for New Adults", "spark"], ["Soirée: j’ai raté l’avion", "ai"], ["Curso sin saber programar", "programming"]])
    assert.ok(!keywordsOf(text).includes(id), text);
});

test("a title names the topics, and a description has to insist to add one", () => {
  assert.deepEqual(topicsOf("Meetup de Kubernetes", "Hablaremos también de datos."), ["cloud"]);
  assert.deepEqual(topicsOf("Encuentro de noviembre", "Charla sobre Kubernetes."), ["cloud"]);
  assert.deepEqual(topicsOf("Café de los jueves", "Para hablar de IA, programación, ciberseguridad o negocio digital."), [], "a list of small talk is about nothing");
  assert.deepEqual(topicsOf("Meetup de Rust", "Abierto a programadores, estudiantes y diseñadores."), topicsOf("Meetup de Rust"), "who may come is not the subject");
  assert.ok(topicsOf("Open Gateway Hackathon", "telecom, api-platform.").includes("networks"), "tags in place of a description count");
});

test("what is not about technology leaves, and what may not be stays marked", () => {
  const verdict = (title, organizer, description) => relevance({ title, organizer, description });
  for (const title of ["Club de videojuegos: Slay The Princess", "Banca, Geopolítica e IA: Qué Mirar Antes de Invertir", "Renta cripto: ¿estás preparado?", "Founders’ Heartbeat Run", "FORINVEST 2027"])
    assert.equal(verdict(title, "Madrid AI Builders"), "no", title);
  for (const title of ["Taller de Python", "Linux Hardening", "Diseño y configuración de VPN IPsec", "Jornada sobre agentes d’IA"]) assert.equal(verdict(title), "yes", title);
  assert.equal(verdict("TEDxCasco Antiguo"), "borderline");
  assert.equal(verdict("Propiedad intelectual e IA"), "borderline");
  assert.equal(relevance({ title: "Encuentro de enero", organizer: null, description: null }), "borderline", "empty fields are not an error");
});

test("the type is read from the title, then from the description", () => {
  assert.equal(typeOf("JSDay Canarias 2027"), "conference");
  assert.equal(typeOf("Afterwork de developers", "meetup"), "networking");
  assert.equal(typeOf("Introducción a Docker", "workshop"), "workshop");
  assert.equal(typeOf("Hackathon de IA", "event"), "hackathon");
});

test("a title that says nothing is judged by its list, its host, its venue and its description", () => {
  const cases = [
    [{ title: "EMMSAD 2027", source: "research" }, "yes"], [{ title: "OpenShellCon Europe", source: "developers.events" }, "yes"],
    [{ title: "CogSci 2027 · Annual Meeting of the Cognitive Science Society", source: "research" }, "borderline"],
    [{ title: "Encuentro mensual", organizer: "Community Builders" }, "yes"], [{ title: "Innovation Brekkie", organizer: "Innovators Hub Sevilla" }, "yes"],
    [{ title: "Encuentro mensual", organizer: "Universidad de Sevilla" }, "borderline"],
    [{ title: "Craft Night", venue: "Hacklab de Tetuán" }, "yes"], [{ title: "Craft Night", venue: "Parque Tecnológico" }, "borderline"],
    [{ title: "CRAFT NIGHT", description: "Juntamos hardware, software libre y hacking." }, "yes"], [{ title: "Craft Night", description: "Trae tu labor de punto." }, "borderline"],
    [{ title: "Euskal Encounter 35", description: "Reunión de aficionados y profesionales de la informática." }, "yes"],
    [{ title: "Tourism Summit", description: "Transforming tourism through innovation, technology and sustainability." }, "borderline"],
  ];
  for (const [event, verdict] of cases) assert.equal(relevance(event), verdict, JSON.stringify(event));
});

test("a hackathon builds something, unless it asks for ideas about people's lives", () => {
  assert.equal(relevance({ title: "barcelonahackathon" }), "yes");
  assert.equal(relevance({ title: "START Barcelona", description: "Hackathon de 24 horas de la START Hack League." }), "yes");
  assert.equal(relevance({ title: "Hackathon Humanización 2027" }), "borderline");
  assert.equal(relevance({ title: "Hackathon de IA para la longevidad" }), "yes", "it names a technology");
});

test("the crawl passes the list, the host and the venue to the rule", () => {
  const doubt = (over) => normalize({ url: "https://x.test/a", start: "2027-06-07", city: "Sevilla", trusted: true, ...over })?.borderline ?? false;
  assert.deepEqual([doubt({ source: "research", title: "EMMSAD 2027" }), doubt({ source: "gancio", title: "Noche abierta", venue: "Hacklab Logout" }), doubt({ source: "congresses", title: "Tourism Innovation Summit 2027" })], [false, false, true]);
  assert.equal(normalize({ url: "https://x.test/b", start: "2027-06-07", source: "eventbrite", title: "The Spark Salon for New Adults", description: "The art of conversation." }), null);
});

test("games that need no computer leave, even from a hacklab", () => {
  const at = { organizer: "Hacklab La Raiz", venue: "Hacklab", description: "Juegos de mesa, retro, arcade y billar en el hacklab." };
  for (const title of ["GAME NIGHT", "Noche de juegos", "Torneo de ajedrez", "Tarde de juegos de mesa"]) assert.equal(relevance({ ...at, title }), "no", title);
  for (const title of ["Craft Night", "Noche abierta", "Programa un motor de ajedrez en Python", "Juegos de mesa con inteligencia artificial"]) assert.equal(relevance({ ...at, title }), "yes", title);
  assert.equal(normalize({ ...at, title: "GAME NIGHT", url: "https://x.test/g", start: "2027-01-22", city: "Madrid", source: "meetup" }), null);
  assert.equal(relevance({ title: "Encuentro mensual", organizer: "Community Builders", description: "Al acabar habrá juegos de mesa." }), "yes", "only the title decides");
});

test("the age of digitalisation is a way to begin, not a subject", async () => {
  const opening = "En la era de la digitalización, la IA y ChatGPT se han vuelto indispensables.";
  assert.deepEqual(keywordsOf("Aprende a manejar la IA", opening), ["ai", "chatgpt"]);
  assert.ok(!keywordsOf("AI course", "In the age of digital transformation, everything changes.").includes("digital-transformation"));
  for (const text of ["Retos reales de digitalización de la industria", "Ayudas para la transformación digital de la pyme"]) assert.ok(keywordsOf("Jornada", text).includes("digital-transformation"), text);
  // What yesterday's index read from the page stays, except that word.
  const url = "https://x.test/curso", event = { id: "a", title: "Aprende a manejar la IA", url, date: "2027-01-20", description: null, topics: ["ai"], keywords: ["ai"] };
  await completeFromPages([event], { text: () => assert.fail("no page is asked for") }, { today: "2026-12-24", clip: (text) => text,
    previous: [{ ...event, page_read: "2026-12-23", description: opening, description_source: "page", keywords: ["ai", "chatgpt", "gemini", "digital-transformation"] }] });
  assert.deepEqual(event.keywords, ["ai", "chatgpt", "gemini"]);
});
