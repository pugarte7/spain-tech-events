import test from "node:test";
import assert from "node:assert/strict";
import { withoutContacts } from "../lib/contacts.mjs";
import { build, normalize } from "../scripts/events.mjs";

test("a contact's name, phone and address leave the text, and the event stays", () => {
  for (const [text, clean] of [
    ["A l'Hospital de Mallorca Contacte i inscripcions: Sr. Nom Cognom, tel.: 600 000 001 Places limitades.", "A l'Hospital de Mallorca Places limitades."],
    ["Taller de Python. Persona de contacto: Nombre Apellido Segundo (nombre.apellido@example.org). Aforo limitado.", "Taller de Python. Aforo limitado."],
    ["Si tienes dudas, escríbenos a eventos@example.com Descubre la IA.", "Descubre la IA."],
    ["Charla de Kubernetes. WhatsApp: +34 600-000-001", "Charla de Kubernetes."],
    ["Inscríbete en el 91 000 00 00 o en la web.", "Inscríbete en el o en la web."],
    ["Dudas a Sra. Nombre Apellido, 600.00.00.01.", "Dudas a."],
  ]) assert.equal(withoutContacts(text), clean);
  for (const text of ["Ponente: Ada Lovelace. Del 12 al 14 de enero de 2027, de 9:00 a 14:00.", "Una ronda de 800 000 000 euros y 700.000.000 usuarios.",
    "Más en https://example.org/e/tickets-2005294195921?id=600000001", "ISO/IEC 27001, 2027-01-14, sala 612"]) assert.equal(withoutContacts(text), text);
});

test("no source and no carried event puts a phone or an address in the index", async () => {
  const now = new Date("2027-01-04T09:00:00Z"), text = "Taller de inteligencia artificial y Python. Contacto: Nombre Apellido, 600 000 001, nombre@example.org. Plazas limitadas.";
  const raw = { source: "sarao", source_id: "1", url: "https://example.org/1", title: "Taller de IA", start: "2027-02-01", city: "Palma", description: text, trusted: true };
  assert.equal(normalize(raw).description, "Taller de inteligencia artificial y Python. Plazas limitadas.");
  const old = { ...normalize(raw), via: "sarao", last_seen: "2027-01-04", description: text };
  const { events } = await build({ only: ["sarao"], now, previous: { events: [old] }, http: { json: async () => { throw new Error("down"); }, text: async () => { throw new Error("down"); } }, directory: [] });
  assert.equal(events.length, 1);
  assert.doesNotMatch(JSON.stringify(events), /600 000 001|nombre@example|Nombre Apellido/);
});
