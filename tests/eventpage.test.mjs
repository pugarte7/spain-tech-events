// The page of an event: what it says, what search engines and chats read of it, its preview, and what
// its address answers once it has gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clock, eventDetails } from "../api/_discovery.js";
import { gone } from "../api/_gone.js";
import { eventHtml } from "../scripts/event-html.mjs";
import { drawImages, eventImage, eventSvg } from "../scripts/event-image.mjs";

const time = clock(new Date("2027-01-04T10:00Z"));
const index = { generated_at: "2027-01-04T06:00:00Z", events: [], sources: {} };
const base = { id: "0123456789", type: "workshop", title: "Vibe Coding Bootcamp", date: "2027-01-19", start: "2027-01-19T18:00:00Z", end: "2027-01-19T20:30:00Z", online: false,
  city: "Madrid", region: "MD", region_name: "Madrid", venue: "Google for Startups Campus", address: "Calle Moreno Nieto 2, Madrid", organizer: "Madrid AI Builders", description: "Un taller para construir una app en una tarde.",
  url: "https://luma.com/vibe", register_url: "https://luma.com/vibe", source: "luma", via: "luma", free: false, price_min: 1800, currency: "EUR", spots_left: 7, capacity: 40, last_seen: "2027-01-04" };
const details = (more = {}) => eventDetails(index, { ...base, ...more }, time);
const page = (more, lang = "es") => eventHtml(details(more), lang, { trail: [["Inicio", "/"], ["Agenda", "/eventos/"]], image: "/img/x.png" });
const said = html => html.replace(/<script[\s\S]*?<\/script>/g, "").split("<main>")[1].split("</main>")[0].replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/\s+/g, " ").trim(); // the hard spaces too
const schemas = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const schema = html => schemas(html).find(s => s["@type"] === "Event");

test("the page says when, where, how much and how many places are left, and leads to the organiser", () => {
  const html = page(), text = said(html);
  for (const words of ["Vibe Coding Bootcamp", "Taller. Organiza Madrid AI Builders", "Martes, 19 de enero de 2027 19:00 a 21:30", "Madrid Google for Startups Campus, Calle Moreno Nieto 2",
    "Desde 1800 €", "7 libres de 40", "Un taller para construir una app en una tarde."]) assert.ok(text.includes(words), `${words} :: ${text}`);
  assert.match(html, /<a class="go" href="https:\/\/luma\.com\/vibe" rel="external noopener" data-event="0123456789">Apuntarse en Luma<\/a>/);
  assert.match(html, /href="\/api\/events\?calendario=0123456789"/);
  const english = said(page({}, "en"));
  for (const words of ["Workshop by Madrid AI Builders", "Tuesday, 19 January 2027 19:00 to 21:30", "From €1,800", "7 left of 40", "Sign up on Luma"]) assert.ok(english.includes(words), `${words} :: ${english}`);
});

test("the button only promises a sign-up where there is one", () => {
  const button = more => page(more).match(/<a class="go"[^>]*>([^<]*)/)?.[1];
  assert.equal(button({ register_url: "https://www.meetup.com/x/events/1/" }), "Apuntarse en Meetup");
  assert.equal(button({ registration: "closed" }), "Ver en Luma");
  assert.equal(button({ spots_left: 0 }), "Ver en Luma");
  assert.equal(button({ register_url: "https://www.congreso.es/2027" }), "Ver en congreso.es");
  assert.equal(button({ url: "javascript:alert(1)", register_url: "javascript:alert(1)" }), undefined);
});

test("what an organiser writes never becomes markup", () => {
  const html = page({ title: 'A <img src=x onerror="a()"> </script><script>b()</script>', description: "<b>c</b>", organizer: "<i>d</i>", venue: "<u>e</u>" });
  assert.doesNotMatch(html, /<img src=x|<script>b|<b>c|<i>d|<u>e/);
  assert.equal(schemas(html).length, 2);
});

test("chats and networks get the event's own title, day, place and picture", () => {
  const html = page();
  assert.match(html, /<title>Vibe Coding Bootcamp \| Spain Tech Events<\/title>/);
  assert.match(html, /property="og:title" content="Vibe Coding Bootcamp"/);
  assert.match(html, /property="og:description" content="Martes, 19 de enero de 2027, 19:00 a 21:30 · Madrid · 1800\s€\. Un taller/);
  assert.match(html, /property="og:image" content="https:\/\/spaintechevents\.com\/img\/x\.png"/);
  assert.match(html, /rel="canonical" href="https:\/\/spaintechevents\.com\/evento\/0123456789\/"/);
  assert.match(html, /hreflang="en" href="https:\/\/spaintechevents\.com\/en\/event\/0123456789\/"/);
});

test("Google gets the event with its zone, its address and its price", () => {
  const event = schema(page());
  assert.deepEqual([event.startDate, event.endDate], ["2027-01-19T19:00:00+01:00", "2027-01-19T21:30:00+01:00"]);
  assert.equal(event.eventAttendanceMode, "https://schema.org/OfflineEventAttendanceMode");
  assert.deepEqual(event.location, { "@type": "Place", name: "Google for Startups Campus", address: { "@type": "PostalAddress", streetAddress: "Calle Moreno Nieto 2, Madrid", addressLocality: "Madrid", addressRegion: "Madrid", addressCountry: "ES" } });
  assert.deepEqual(event.offers, { "@type": "Offer", url: "https://luma.com/vibe", price: 1800, priceCurrency: "EUR", availability: "https://schema.org/InStock" });
  assert.equal(schema(page({ free: true, price_min: null })).offers.price, 0);
  assert.equal(schema(page({ spots_left: 0 })).offers.availability, "https://schema.org/SoldOut");
  const unpriced = schema(page({ free: null, price_min: null }));
  assert.deepEqual([unpriced.offers, unpriced.isAccessibleForFree], [undefined, undefined]);
  const online = schema(page({ online: true, city: null, venue: null, address: null }));
  assert.deepEqual([online.location, online.eventAttendanceMode], [{ "@type": "VirtualLocation", url: "https://luma.com/vibe" }, "https://schema.org/OnlineEventAttendanceMode"]);
});

test("an event with only its month has no day, no calendar and nothing for Google to misread", () => {
  const html = page({ date: "2027-06-01", start: "2027-06-01", end: "2027-06-30", date_precision: "month" });
  assert.match(said(html), /Junio de 2027 Día por confirmar/);
  assert.equal(schema(html), undefined);
  assert.doesNotMatch(html, /calendario=/);
});

test("open calls, old readings and open lists are said", () => {
  const html = page({ cfp_url: "https://sessionize.com/x", cfp_end: "2027-01-10", source: "sarao", via: "sarao", last_seen: "2027-01-02" }), text = said(html);
  assert.match(text, /Ponencias Propuestas hasta el 10 de enero/);
  assert.match(html, /href="https:\/\/sessionize\.com\/x" rel="external noopener">Proponer una charla/);
  assert.match(text, /Datos de una lectura anterior/);
  assert.match(text, /Datos de Sarao \(CC BY 4\.0\)/);
});

test("the preview holds any title, and its address changes only when it does", () => {
  const lines = title => [...eventSvg(details({ title }), "es").matchAll(/font-family="Fraunces" font-size="(\d+)"[^>]*>([^<]*)/g)].map(m => [Number(m[1]), m[2]]).slice(0, -1);
  assert.deepEqual(lines("🚀 Bilbao AI"), [[88, "Bilbao AI"]]);
  const long = lines("Congreso internacional sobre la transformación del empleo público ante la automatización y la inteligencia artificial en las administraciones de toda España y Europa durante la próxima década y las siguientes");
  assert.ok(long.length === 5 && long.at(-1)[1].endsWith("…"), JSON.stringify(long));
  assert.equal(lines("Hiperpersonalizacionautomatizadadeextremoaextremo").at(-1)[1].endsWith("…"), true);
  assert.equal(eventImage(details(), "es").path, eventImage(details({ spots_left: 3 }), "es").path);
  assert.notEqual(eventImage(details(), "es").path, eventImage(details({ city: "Bilbao" }), "es").path);
  assert.notEqual(eventImage(details(), "es").path, eventImage(details(), "en").path);
});

// The daily reading of the owner's computer runs these tests on a clone with nothing installed.
const installed = await import("@resvg/resvg-js").then(() => true, () => false);
test("the pictures are drawn at the size the networks ask for, with a date that uploads each one once", { skip: !installed && !process.env.CI }, async t => {
  const dest = mkdtempSync(join(tmpdir(), "ste-img-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));
  const image = eventImage(details(), "es");
  await drawImages([image, image], dest);
  const png = readFileSync(join(dest, image.path));
  assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 1200, 630]);
  assert.ok(png.length > 15000, "the letters are drawn");
  assert.equal(statSync(join(dest, image.path)).mtimeMs, 0);
});

test("the address of an event that has gone says so and leads to the agenda", async () => {
  const answer = gone("/evento/0123456789/index.html"), html = await answer.text();
  assert.equal(answer.status, 404);
  assert.match(html, /<h1>Este evento ya no está en la agenda<\/h1>/);
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /href="\/eventos\/"/);
  assert.match(await gone("/en/event/0123456789/").text(), /This event is no longer listed/);
  const cut = gone("/evento/0123456789");
  assert.deepEqual([cut.status, cut.headers.get("location")], [308, "/evento/0123456789/"]);
  for (const other of ["/", "/evento/", "/evento/nope/", "/evento/0123456789/x", "/en/evento/0123456789/"]) assert.equal(gone(other), null, other);
});
