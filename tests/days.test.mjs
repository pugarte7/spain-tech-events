import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dayNamed } from "../api/_days.js";
import { clock, findEvents } from "../api/_discovery.js";
import { handle } from "../api/mcp.js";
import events from "../api/events.js";

const index = JSON.parse(readFileSync("data/events.json", "utf8"));
// The function reads the published index: a day with other events failed against its own new data.
globalThis.fetch = async () => Response.json(index);
const at = (query) => events.fetch(new Request(`https://spaintechevents.com/api/events?${new URLSearchParams(query)}`, { headers: { "x-ste-internal": "1" } }));
const page = async (query) => (await at(query)).text();
const cards = async (query) => (await at({ ...query, formato: "json" })).json();
const { today } = clock(), ahead = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);

test("a day as people write it", () => {
  const days = { hoy: "2026-12-28", "Mañana": "2026-12-29", "pasado mañana": "2026-12-30", "el sábado": "2027-01-02", lunes: "2026-12-28", "próximo lunes": "2027-01-04",
    "27/12/2026": "2026-12-27", "1-2-27": "2027-02-01", "12/27/2026": "2026-12-27", "2027/1/5": "2027-01-05", "2027-01-05": "2027-01-05", "31/12": "2026-12-31",
    "27/12": "2026-12-27", "5 de enero": "2027-01-05", "3 de marzo del 2027": "2027-03-03", "1º de marzo": "2027-03-01", "January 5th, 2027": "2027-01-05", tomorrow: "2026-12-29" };
  for (const [said, day] of Object.entries(days)) assert.equal(dayNamed(said, "2026-12-28"), day, said);
  for (const said of ["", "pronto", "2027-02-30", "31/02/2027", "enero", "2027", "la semana que viene", "27 de foo"]) assert.equal(dayNamed(said, "2026-12-28"), null, said);
});

test("a link takes those days, and says which one it could not read", async () => {
  const tomorrow = await page({ desde: "mañana" }), iso = await page({ desde: ahead(1) });
  const total = (html) => /<p>([\d.]+) eventos?,/.exec(html)?.[1];
  assert.equal(total(tomorrow), total(iso));
  assert.match(tomorrow, /<p>Desde el \d{1,2} de \p{L}+ de \d{4}\./u);
  assert.doesNotMatch(iso, /<p>Desde el /);
  assert.match(tomorrow, new RegExp(`desde=${ahead(1)}`), "the links it gives say the day, not «mañana»");
  const lost = await page({ desde: "pronto <b>", hasta: "nunca" });
  assert.match(lost, /<p>No entiendo las fechas «pronto &#60;b&#62;» y «nunca», así que esta búsqueda va sin ellas\. Valen fechas como 27\/12\/2026/);
  assert.equal(total(lost), total(await page({})));
  assert.match(await page({ desde: ahead(9), hasta: ahead(2) }), /es anterior a la primera/);
  assert.match(await page({ hasta: ahead(-3) }), /<p>El [^<]+ ya ha pasado\.<\/p>/);
  const { structuredContent, asked } = await cards({ desde: "pronto", hasta: ahead(40) });
  assert.deepEqual([structuredContent.unread_dates, asked.from, asked.to], [["pronto"], undefined, ahead(40)]);
  assert.equal((await cards({ desde: ahead(9), hasta: ahead(2) })).structuredContent.reason, "dates");
  assert.ok(!("unread_dates" in (await cards({ desde: "hoy" })).structuredContent));
});

test("a link finds the open calls for talks, with the day they close and where to propose", async () => {
  const { total, events: [first] } = findEvents(index, { cfp: "open", limit: "1" });
  for (const cfp of ["open", "abierto", "si"]) assert.equal((await cards({ cfp })).structuredContent.total, total, cfp);
  if (total) {
    const html = await page({ cfp: "open" });
    assert.match(html, /<h1>Eventos tech que buscan ponentes en España<\/h1>/);
    assert.match(html, /Propuestas hasta el \d{1,2} de \p{L}+ de \d{4}/u);
    assert.ok(html.includes(`Proponer una charla: <a href="${first.cfp_url.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}"`));
  }
  assert.doesNotMatch(await page({ tipo: "conference" }), /Proponer una charla:/);
});

test("the tool's text and the card point at the call", async () => {
  const call = { id: "ab00000001", title: "Feria de código", type: "conference", topics: [], keywords: [], date: "2027-04-10", start: "2027-04-10", city: "Bilbao", region: "PV", region_name: "País Vasco",
    online: false, url: "https://example.com/feria", cfp_url: "https://example.com/propuestas", cfp_end: "2027-02-15T22:59:00Z", source: "sessionize", first_seen: "2026-12-01" };
  const env = { now: new Date("2026-12-28T10:00:00Z") };
  const { result } = await handle({ ...index, events: [call] }, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: { cfp: "open" } } }, { ...env, bare: true });
  assert.match(result.structuredContent.message, /Propuestas hasta el 15 de febrero de 2027\nhttps:\/\/example\.com\/propuestas/);
  assert.match(result.structuredContent.cards_html, /propuestas hasta el 15 de febrero de 2027 · <a href="https:\/\/example\.com\/propuestas" target="_blank">Proponer una charla/);
  assert.match(result.structuredContent.cards_url, /\/tarjetas\/\?cfp=open$/);
  const read = (name) => readFileSync(`api/_cards/${name}`, "utf8");
  const card = vm.runInNewContext(`${["pixels.js", "scenes.js", "words.js", "card.js"].map(read).join("\n")}\n(e, proposing) => { es = true; return proposing === "saved" ? savedItem(e, "", true) : cardHtml(e, proposing); }`, { URL, navigator: {} });
  const shown = { ...call, cfp_status: "open" };
  assert.match(card(shown, true), /href="https:\/\/example\.com\/propuestas"[^>]*>Proponer /);
  assert.match(card(shown), /href="https:\/\/example\.com\/feria"[^>]*>Web /);
  assert.match(card(shown, "saved"), /href="https:\/\/example\.com\/propuestas"[^>]*>Proponer una charla<.*[^]*href="https:\/\/example\.com\/feria"[^>]*>Abrir la web</);
  assert.match(card(shown), /ponencias<\/dt><dd>Hasta 15 feb</);
});
