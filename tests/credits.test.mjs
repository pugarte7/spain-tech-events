// The credit that open lists ask for travels with each of their events.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import events from "../api/events.js";
import { findEvents } from "../api/_discovery.js";

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const event = (n, fields) => ({ id: `bbbbbbbb0${n}`, title: `Noche de Python ${n}`, type: "meetup", topics: [], city: "Barcelona", region: "CT", online: false,
  date: day(n), start: `${day(n)}T18:00:00+01:00`, url: `https://example.com/${n}`, first_seen: day(0), last_seen: day(0), ...fields });
const index = { version: 3, generated_at: new Date().toISOString(), communities: [], sources: {}, events: [
  event(1, { source: "luma", via: "luma", also_sources: ["hackbarna"] }), event(2, { source: "sarao", via: "sarao" }), event(3, { source: "luma", via: "luma" })] };

test("each event carries the credit of every list it comes from, in both views", () => {
  for (const view of ["full", "summary"]) {
    const found = findEvents(index, { view }).events;
    assert.deepEqual(found.map((e) => e.credits?.map((c) => c.name)), [["HackBarna Digest"], ["Sarao"], undefined], view);
    assert.deepEqual(found[1].credits, [{ name: "Sarao", url: "https://saraoia.com", license: "CC BY 4.0" }]);
  }
});

test("the page of a search shows the credit with its link", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(index));
  try {
    const html = await (await events.fetch(new Request("https://credits.test/api/events?q=python"))).text();
    assert.match(html, /Noche de Python 1<\/strong>[^\n]*Fuente: HackBarna Digest/);
    assert.match(html, /Fuentes con licencia: HackBarna Digest, <a href="https:\/\/digest\.hackbarna\.com">/);
    assert.equal(html.match(/Fuente: /g).length, 2);
  } finally { globalThis.fetch = real; }
});

test("the MIT notices are kept whole", () => {
  const notices = readFileSync(new URL("../data/NOTICES.md", import.meta.url), "utf8");
  assert.equal(notices.match(/The above copyright notice and this permission notice shall be included/g).length, 3);
  assert.match(notices, /Source: HackBarna Digest/);
});
