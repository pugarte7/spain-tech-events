import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordsOf, relevance, topicsOf, typeOf, TOPIC_NAMES } from "../lib/classify.mjs";
import { tools } from "../api/mcp.js";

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
  for (const title of ["Club de videojuegos: Slay The Princess", "Craft Night", "Banca, Geopolítica e IA: Qué Mirar Antes de Invertir", "Renta cripto: ¿estás preparado?", "Founders’ Heartbeat Run"])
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
