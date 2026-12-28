import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isIn, namesakes, placeName, resolve } from "../api/_places.js";
import { municipalities } from "../api/_municipalities.js";
import { findCommunities, findEvents, listFilters, QueryError } from "../api/_discovery.js";
import { analytics, handle } from "../api/mcp.js";
import { cardsLink } from "../api/_show.js";
import events from "../api/events.js";
import { normalize } from "../scripts/events.mjs";

const now = new Date("2026-12-21T12:00:00Z"), env = { now };
const event = (source_id, city, more = {}) => normalize({ source_id, source: "example", url: `https://example.org/${source_id}`, title: "Cloud meetup",
  organizer: "Cloud Group", start: "2027-01-29", trusted: true, city, ...more });
const TOWNS = ["Madrid", "Madrid", "Barcelona", "Bilbao", "Urduliz", "Donostia", "Vigo", "Santiago de Compostela", "Murcia", "Palma", "Las Palmas de Gran Canaria",
  "Santa Cruz de Tenerife", "Valencia", "Alicante", "Málaga", "Marbella", "Girona", "Pamplona", "Granada", "Toledo"];
const index = { generated_at: now.toISOString(), events: [...TOWNS.map((city, i) => event(`e${i}`, city, { organizer: `Cloud Group ${i}` })), event("net", null, { online: true, title: "Remote meetup" })],
  communities: [{ id: "tenerife", name: "Isla Tech", city: "Tenerife", region: "CN" }, { id: "bilbao", name: "Bilbo Makers", city: "Bilbao", region: "PV" }] };
const read = (text, field = "city") => {
  const { place, corrected, options, reason } = resolve(text, { field, index });
  return place ? `${place.kind} ${placeName(place)}${corrected ? " *" : ""}` : `${reason}: ${options.map(placeName).join(", ")}`;
};
const cities = (args) => findEvents(index, args, env).events.map((e) => e.city).sort();

// `=` in the second column is the same place in the box of the page, where Madrid is a region.
const TABLE = {
  "the other official language and the old names": [["Bilbo", "town Bilbao"], ["Donostia", "town San Sebastián"], ["Gasteiz", "town Vitoria"], ["La Coruña", "town A Coruña"],
    ["Lérida", "town Lleida"], ["Gerona", "town Girona"], ["Iruña", "town Pamplona"], ["Iruñea", "town Pamplona"], ["Alacant", "town Alicante"], ["Castelló", "town Castellón"],
    ["Castellón", "town Castellón"], ["Orense", "town Ourense"], ["Xixón", "town Gijón"], ["Uviéu", "town Oviedo"], ["San Cugat", "town Sant Cugat"]],
  "the short and the familiar names": [["Donosti", "town San Sebastián"], ["Compostela", "town Santiago de Compostela"], ["Santiago", "town Santiago de Compostela"], ["Coruña", "town A Coruña"],
    ["Acoruña", "town A Coruña *"], ["Vitoria", "town Vitoria"], ["Vitoria-Gasteiz", "town Vitoria"], ["Barna", "town Barcelona"], ["Madriz", "town Madrid *"], ["Sanse", "town San Sebastián de los Reyes"],
    ["Santa Cruz", "town Santa Cruz de Tenerife"], ["Las Palmas", "town Las Palmas"], ["Palma", "town Palma"], ["Jerez", "town Jerez de la Frontera"]],
  "the foreign names": [["Seville", "town Sevilla"], ["Saragossa", "town Zaragoza"], ["Corunna", "town A Coruña"], ["Cordova", "town Córdoba"]],
  "the abbreviations and the airports": [["BCN", "town Barcelona"], ["VLC", "town Valencia"], ["Zgz", "town Zaragoza"], ["SVQ", "town Sevilla"], ["AGP", "town Málaga"], ["bio", "town Bilbao"],
    ["TFN", "island Tenerife"]],
  "the words around the name": [["Madrid capital", "town Madrid"], ["Bilbao (Bizkaia)", "town Bilbao"], ["Bilbao, Spain", "town Bilbao"], ["Madrid, España", "town Madrid", "region Madrid"],
    ["ciudad de Vigo", "town Vigo"], ["en Vigo", "town Vigo"], ["28001 Madrid", "town Madrid", "region Madrid"], ["Alicante / Alacant", "town Alicante"], ["Mieres, Girona", "town Mieres (Girona)"],
    ["Mieres Asturias", "town Mieres (Asturias)"], ["  MÁLAGA ", "town Málaga"], ["cerca de Bilbao", "town Bilbao"], ["near Vigo", "town Vigo"], ["Bilbao y alrededores", "town Bilbao"],
    ["zona de Bilbao", "town Bilbao"], ["cerca de Bilvao", "town Bilbao *"], ["la provincia de Málaga", "province Málaga"], ["Talavera, Toledo", "town Talavera de la Reina"], ["sansebastian", "town San Sebastián *"]],
  "regions, provinces, islands and areas": [["Bizkaia", "province Bizkaia"], ["Vizcaya", "province Bizkaia"], ["Euskadi", "region Euskadi"], ["País Vasco", "region Euskadi"], ["Galicia", "region Galicia"],
    ["Galiza", "region Galicia"], ["Cataluña", "region Catalunya"], ["Baleares", "region Illes Balears"], ["AN", "region Andalucía"], ["ES-MC", "region Murcia"], ["Mallorca", "island Mallorca"],
    ["Tenerife", "island Tenerife"], ["Gran Canaria", "island Gran Canaria"], ["Ibiza", "island Ibiza"], ["isla de La Palma", "island La Palma"], ["Costa del Sol", "area Costa del Sol"],
    ["Rías Baixas", "area Rías Baixas"], ["Maresme", "area Maresme"], ["España", "country España"]],
  "several places at once": [["Bilbao o Vitoria", "several Bilbao, Vitoria"], ["Bilbao y Donostia", "several Bilbao, San Sebastián"], ["Bilbao, Vitoria o Donosti", "several Bilbao, Vitoria, San Sebastián"],
    ["Bilbao/Vitoria", "several Bilbao, Vitoria"], ["Bilvao, Vitoria", "several Bilbao, Vitoria *"], ["Madrid, Barcelona", "several Madrid, Barcelona"], ["Getafe y Madrid", "several Getafe, Madrid"],
    ["Castilla y León", "region Castilla y León"], ["Vilanova i la Geltrú", "town Vilanova i la Geltrú"]],
  "a name of several places": [["Valencia", "town Valencia"], ["Comunitat Valenciana", "region Comunidad Valenciana"], ["Madrid", "town Madrid", "region Madrid"], ["Murcia", "town Murcia", "region Murcia"],
    ["Comunidad de Madrid", "region Madrid"], ["provincia de Málaga", "province Málaga"], ["Málaga", "town Málaga"]],
  "ordinary mistakes": [["Bilvao", "town Bilbao *"], ["Bibao", "town Bilbao *"], ["Barclona", "town Barcelona *"], ["Barcelon", "town Barcelona *"], ["Madird", "town Madrid *"], ["Madrd", "town Madrid *"],
    ["Sevila", "town Sevilla *"], ["Valecia", "town Valencia *"], ["Balencia", "town Valencia *"], ["Zaragosa", "town Zaragoza"], ["Malga", "town Málaga *"], ["Vigoo", "town Vigo *"], ["Bigo", "town Vigo *"],
    ["Granda", "town Granada *"], ["Donsotia", "town San Sebastián *"], ["Valadolid", "town Valladolid *"], ["Salamnca", "town Salamanca *"], ["Mayorca", "island Mallorca *"]],
};
for (const [what, rows] of Object.entries(TABLE)) test(`places: ${what}`, () => {
  for (const [text, city, box = city] of rows) {
    // Madrid is one word in both fields, and a mistake in it too.
    assert.equal(read(text), city, `${text} as a city`);
    const inBox = read(text, "region");
    assert.ok([box, box.replace("town Madrid", "region Madrid")].includes(inBox), `${text} in the box of the page: ${inBox}`);
  }
});

test("every municipality is itself, by its name and by its code, and never a bigger one", () => {
  for (const [code, town] of municipalities) {
    const { place, corrected } = resolve(town.name, { index }), byCode = resolve(code, { index }).place;
    // Ibiza is a town and its island. The two of a kind are what people call the big one, and have both.
    assert.ok(place?.towns?.has(code) && !corrected, `${town.name} (${code}) is ${place?.name}`);
    assert.deepEqual([...byCode.towns], [code]);
    assert.ok([...place.towns].every((c) => municipalities.get(c).name === town.name) || place.kind === "island" || ["Pozuelo", "Castelló"].includes(town.name), `${town.name} is more than itself`);
  }
});

test("a real town is not a mistake for a bigger one", () => {
  for (const name of ["Vigo", "Vic", "Elda", "Elche", "Mérida", "Soria", "Oria", "Lérida", "Rus", "Bot", "Moya", "Mota del Cuervo", "Málaga del Fresno", "Barcena de Cicero", "Vilbao"]) {
    const { place, corrected } = resolve(name, { index });
    if (name === "Vilbao") assert.ok(corrected); else assert.ok(!corrected && place, name);
  }
  assert.equal(read("Oria"), "town Oria (Almería)");
  // Talavera is a village of Lleida. Nothing there, and the bigger one is offered.
  assert.deepEqual(namesakes(resolve("Talavera").place).map(placeName), ["Talavera de la Reina"]);
});

test("a doubt is offered and never guessed", () => {
  assert.match(read("Alcalá"), /^ambiguous: Alcalá de Henares, Alcalá de Guadaíra/);
  assert.match(read("Bilbao o Alcalá"), /^ambiguous: Bilbao, Alcalá de Henares/);
  assert.equal(read("Bilbao o Lisboa"), "unknown: Bilbao");
  // Foreign cities by their Spanish names, and not the Spanish village that looks like one.
  for (const text of ["París", "Lisboa", "Londres", "Córdoba, Argentina", "Oporto", "Coímbra", "Burdeos", "Marsella", "Ginebra", "Bruselas", "Múnich", "Colonia", "Florencia",
    "Venecia", "Turín", "Praga", "Varsovia", "Tánger", "Casablanca", "Ciudad de México"]) for (const field of ["city", "region"]) assert.equal(read(text, field), "abroad: ", text);
  // The first word of a longer name is no place when it is an ordinary word.
  assert.equal(read("casa"), "unknown: Casa de Uceda (Guadalajara)");
  for (const text of ["torre", "puente", "santa", "vila", "ciudad", "villa", "isla", "norte", "campus", "monte"]) assert.ok(!resolve(text, { index }).place, text);
  for (const text of ["Atlantis", "xx", "???"]) assert.match(read(text), /^unknown/, text);
  // Every name that is offered is that same place when it is written back.
  for (const text of ["Alcalá", "Medina", "Villanueva", "Oporto", "Mieres"]) for (const option of resolve(text, { index }).options ?? [])
    assert.equal(placeName(resolve(placeName(option), { index }).place), placeName(option), text);
});

test("tools: the same places in both searches, with what was understood", () => {
  assert.deepEqual(cities({ city: "Bilbo" }), ["Bilbao"]);
  assert.deepEqual(findEvents(index, { city: "Bilvao" }, env).understood, [{ field: "city", typed: "Bilvao", place: "Bilbao", kind: "town", province: "Bizkaia", corrected: true }]);
  assert.equal(findEvents(index, { city: "bilbao" }, env).understood, undefined, "its own name needs no word");
  assert.equal(findEvents(index, { region: "Cataluña" }, env).understood, undefined);
  assert.deepEqual(cities({ city: "Vizcaya" }), ["Bilbao", "Urduliz"]);
  assert.deepEqual(cities({ region: "Bizkaia" }), ["Bilbao", "Urduliz"], "a province is not its whole region");
  assert.equal(cities({ city: "Euskadi" }).length, 3);
  assert.deepEqual(cities({ region: "Costa del Sol" }), ["Marbella", "Málaga"].sort());
  assert.equal(findEvents(index, { region: "España" }, env).total, index.events.length, "the country is no filter");
  assert.deepEqual(cities({ city: "Bilvao", radius_km: "20" }), ["Bilbao", "Urduliz"]);
  assert.deepEqual(cities({ province: "Vizcaia" }), ["Bilbao", "Urduliz"]);
  assert.deepEqual(cities({ province: "Bizkaia", city: "Urduliz" }), ["Urduliz"]);
  assert.throws(() => findEvents(index, { city: "Mallorca", radius_km: "20" }, env), /needs a town/);
  assert.deepEqual([cities({ city: "Bilbao o Donostia" }), cities({ region: "Bilbao o Donostia" })], [["Bilbao", "San Sebastián"], ["Bilbao", "San Sebastián"]]);
  assert.deepEqual(cities({ province: "Bizkaia y Gipuzkoa" }).length, 3);
  assert.equal(findEvents(index, { city: "Lorca o Basauri" }, env).no_match.nearest[0].city, "Bilbao", "the nearest to any of them");
  // An organiser that names only the island is on it, and in no town of it.
  const groups = (city) => findCommunities(index, { city }, env).communities.map((c) => c.id);
  assert.deepEqual([groups("Tenerife"), groups("Santa Cruz de Tenerife"), groups("Vilbao")], [["tenerife"], [], ["bilbao"]]);
});

test("tools: the places inside a query", () => {
  const ask = (query, more) => findEvents(index, { query, ...more }, env);
  for (const [query, city] of [["Bilbo", "Bilbao"], ["Gerona", "Girona"], ["Iruña", "Pamplona"], ["Bilvao", "Bilbao"], ["VLC", "València"]])
    assert.deepEqual(ask(query).events.map((e) => resolve(e.city).place.name), [resolve(city).place.name], query);
  assert.equal(ask("Cataluña").total, 2);
  const both = ask("cloud Donosti", { match: "all" });
  assert.deepEqual([both.total, both.understood[0].place], [1, "San Sebastián"]);
  assert.deepEqual(["Robótica Bilvao", "Bilbao, Spain"].map((q) => ask(q).understood[0].query), ["Robótica Bilbao", "Bilbao"]);
  assert.deepEqual(ask("Costa del Sol").events.map((e) => e.city).sort(), ["Marbella", "Málaga"].sort());
  // A query that is a place and nothing else is not each of its words.
  assert.deepEqual(ask("Santa Cruz").events.map((e) => e.city), ["Santa Cruz de Tenerife"]);
  assert.equal(ask("Bilbao, Spain").total, ask("Bilbao").total);
  assert.deepEqual([ask("San Cugat").total, ask("San Cugat").no_match.nearest[0].city], [0, "Barcelona"]);
  assert.equal(ask("eventos cerca de Bilbao").total, ask("Bilbao").total);
  assert.equal(ask("casa").understood, undefined);
  assert.deepEqual(ask("cloud, Zgz").total, index.events.length, "the subject is not lost");
  // Words that are also small towns stay words, and those that nobody knows give nothing.
  for (const word of ["cloud", "remote", "Rus", "zzzz", "kubernetes"]) assert.equal(ask(word).understood, undefined, word);
  assert.deepEqual(ask("meetup").total, index.events.length);
});

test("tools: a known place with nothing is not an unknown one", () => {
  const { total, no_match } = findEvents(index, { city: "Lorca" }, env);
  assert.deepEqual([total, no_match.place], [0, "Lorca"]);
  assert.deepEqual([no_match.nearest[0].city, no_match.nearest[0].events], ["Murcia", 1]);
  assert.ok(no_match.nearest[0].distance_km > 40 && no_match.nearest[0].distance_km < 80);
  const near = findEvents(index, { query: "cloud", city: "Basauri" }, env).no_match;
  assert.deepEqual([near.nearest_first, near.suggestions[0].city], [true, "Bilbao"], "the suggestions are the nearest ones");
  assert.deepEqual(findEvents(index, { query: "Lorca" }, env).no_match.place, "Lorca");
});

test("an unknown place answers with the closest names, and its error never repeats what was written", async () => {
  const msg = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: { city: "Alcalá secreta" } } };
  const reply = await handle(index, msg, env), { isError, structuredContent, content } = reply.result;
  assert.ok(isError);
  assert.equal(content[0].text, structuredContent.error);
  assert.ok(!/secreta/.test(JSON.stringify(reply)));
  const [sent] = analytics({}, msg, reply, Date.now());
  assert.ok(!/secreta/.test(sent.properties.$mcp_error_message) && sent.properties.$mcp_error_type === "not_found");
  assert.throws(() => findEvents(index, { city: "Alcalá" }, env), (e) => e instanceof QueryError && /Alcalá de Henares/.test(e.message) && e.details.places.length > 1);
  assert.throws(() => findEvents(index, { city: "París" }, env), /not in Spain/);
  // What was understood goes to who asked, and is not counted.
  const ok = { ...msg, params: { ...msg.params, arguments: { city: "Bilvao" } } }, [counted] = analytics({}, ok, await handle(index, ok, env), Date.now());
  assert.ok(!/understood|Bilbao/.test(JSON.stringify({ ...counted.properties, $mcp_tool_description: "" })));
});

test("every place that list_filters names finds its events and groups", () => {
  const filters = listFilters(index, env), local = { online: "false" };
  for (const [city, n] of Object.entries(filters.cities)) assert.equal(findEvents(index, { city, ...local }, env).total, n, city);
  for (const [province, n] of Object.entries(filters.provinces)) assert.equal(findEvents(index, { province }, env).total, n, province);
  for (const [code, { name, events: n }] of Object.entries(filters.regions)) for (const region of [code, name]) assert.equal(findEvents(index, { region, ...local }, env).total, n, region);
  assert.equal(filters.cities["San Sebastián"], 1);
});

test("the text, the link and the page say the place that was understood", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
  const { message } = (await handle(index, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: { city: "Bilvao" } } }, env)).result.structuredContent;
  assert.match(message, /^Resultados de Bilbao\. He encontrado 1 evento\./);
  const link = (city) => new URL(cardsLink("https://x.test", { city }, index.events, index).url).searchParams;
  assert.deepEqual([...link("Bilbo")], [["lugar", "Bilbo"]]);
  assert.deepEqual([...link("Madrid")], [["ciudad", "Madrid"]], "the box takes Madrid for the region");
  const headers = { "user-agent": "check", dnt: "1" };
  const open = async (query) => (await events.fetch(new Request(`https://spaintechevents.com/api/events?${new URLSearchParams(query)}`, { headers }))).text();
  assert.match(await open({ lugar: "Bilvao" }), /<h1>Eventos tech, Bilbao<\/h1>\s*<p>Resultados de Bilbao\.<\/p>/);
  assert.match(await open({ q: "Bilbo", lugar: "Madrid" }), /<h1>Eventos tech de Bilbo, Madrid<\/h1>/);
  assert.match(await open({ lugar: "Alcalá" }), /Hay varios sitios con ese nombre[^]*lugar=Alcal%C3%A1\+de\+Henares/);
  assert.match(await open({ lugar: "Lorca" }), /No hay eventos con esa búsqueda[^]*Murcia, a \d+ km/);
  assert.match(await open({ q: "Lorca" }), /events\?lugar=Murcia"/, "a place written as the subject gives way to the other");
  assert.match(await open({ lugar: "París" }), /Solo hay eventos en España/);
  const json = JSON.parse(await open({ lugar: "Alcalá", formato: "json" }));
  assert.deepEqual([json.isError, json.structuredContent.reason], [true, "ambiguous"]);
});

test("the names travel with the function, and their sources are credited", () => {
  const at = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const [zip] = /^zip -qr .*$/m.exec(at("scripts/deploy_aws.sh"));
  for (const file of at("api/_places.js").concat(at("api/_municipalities.js")).matchAll(/"\.\.\/(data\/[\w.]+)"/g)) assert.ok(zip.includes(file[1]), file[1]);
  for (const words of ["Wikidata", "www.ine.es", "CC0"]) assert.ok(at("data/NOTICES.md").includes(words), words);
  const { towns } = JSON.parse(at("data/places.json"));
  assert.equal(Object.keys(towns).length, municipalities.size);
  assert.ok(isIn(resolve("Palma").place)({ city: "Palma de Mallorca", region: "IB" }));
});
