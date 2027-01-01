import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { endDay, findEvents, SITE, validDay } from "../api/_discovery.js";
import { llms } from "../scripts/discovery.mjs";
import { english, landing } from "../scripts/landing.mjs";
import { invite, shift } from "../web/calendar.js";
import { lookup } from "../web/listing.js";
import mcp, { respond } from "../api/mcp.js";
import stars, { githubStars } from "../api/stars.js";

function build(t) {
  const output = mkdtempSync(join(tmpdir(), "ste-build-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  execFileSync(process.execPath, ["scripts/site.mjs", output]);
  return { output, read: file => readFileSync(join(output, file), "utf8") };
}

test("the setup page has one MCP link, one rotating agent slot and a discoverable skill", async (t) => {
  const { output, read } = build(t);
  assert.equal(read("api/v1/events.json"), readFileSync("data/events.json", "utf8"));
  assert.deepEqual(readdirSync(join(output,"api")), ["v1"]);
  assert.ok(!readdirSync(output).includes("shared"));
  const html = read("index.html");
  const url = "https://spaintechevents.com/mcp";
  assert.doesNotMatch(html, /role="tab|mcp add|mcpServers/);
  const [lead, rest] = html.split('<div class="connect">');
  const clients = [...lead.matchAll(/<img src="\/agents\/[^"]+" alt="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(clients, ["Instinct","Claude Code","Codex","Cursor","Hermes","Grok","Muse"]);
  assert.doesNotMatch(rest, /src="\/agents\//);
  for (const [,file] of html.matchAll(/(?:src|href)="\/(agents\/[^"]+|fonts\/[^"]+)"/g))
    assert.ok(readFileSync(join(output,file)).length > 0, file);
  assert.match(html, /id="github" href="https:\/\/github\.com\/pugarte7\/spain-tech-events"/);
  assert.doesNotMatch(html, /id="(motion|again)"|data-entry/);
  assert.ok(read("wave.js").length);
  const en = read("en/index.html");
  assert.match(en, /<html lang="en">/);
  assert.match(en, /property="og:title" content="Find tech events in Spain"/);
  assert.match(en, /<a lang="en" hreflang="en" aria-current="true"/);
  assert.match(en, /<span id="subject">tech events<\/span>/);
  assert.match(en, /<span class="sr">your agent<\/span>/);
  assert.doesNotMatch(en, / data-en=|Preguntas frecuentes/);
  for (const page of [html, en]) {
    const footer = page.split("<footer>")[1];
    assert.match(footer, /href="https:\/\/saraoia.com\/">Sarao \(CC BY 4.0\)<\/a>/);
    assert.match(footer, /href="https:\/\/digest.hackbarna.com\/">HackBarna Digest<\/a>/);
    assert.match(footer, /spain-tech-events\/blob\/main\/docs\/sources\.md"/);
    assert.equal(visibleText(page).split(url).length, 2);
    const ticket = page.split('<div class="command">')[1].split("</div>")[0];
    assert.match(ticket, /<img src="\/favicon\.svg"[^>]+alt=""/);
    assert.equal(visibleText(ticket.match(/<code id="address">(.+)<\/code>/)[1]), url);
    assert.match(ticket, /<button type="button" id="copy" aria-describedby="address" disabled>/);
    assert.match(page, /role="status" id="message" class="sr" aria-atomic="true"/);
  }
  assert.doesNotMatch(html, /<article|id="(agenda|filters|results)"|type="search"/);
  assert.match(html, /data-stars/);
  assert.doesNotMatch(read("app.js"), /fetch\((?!"\/api\/stars")|events\.json|localStorage|mcp add|mcpServers/);
  assert.ok(read("listing.js").length);
  const response = await mcp.fetch(new Request(url, { headers: { accept: "text/event-stream" } }));
  assert.equal(response.status,405);
  const about = await response.json();
  const [skill] = JSON.parse(read(".well-known/skills/index.json")).skills;
  assert.equal(skill.name,about.server.name);
  assert.equal(about.skill,new URL("/.well-known/skills/" + skill.name + "/SKILL.md",url).href);
  const md = read(new URL(about.skill).pathname);
  assert.equal(md,readFileSync("skills/spain-tech-events/SKILL.md","utf8"));
  assert.ok(md.includes(skill.description));
  for (const file of skill.files) assert.equal(read(`.well-known/skills/${skill.name}/${file}`),readFileSync(`skills/${skill.name}/${file}`,"utf8"));
  assert.ok(skill.files.every((file) => file === "SKILL.md" || md.includes(`/.well-known/skills/${skill.name}/${file}`)));
  assert.ok(clients.every(name => md.includes(name)));
  const urls = [...new Set(md.match(/https:\/\/[^\s"`]+/g))];
  assert.ok(urls.includes(url) && urls.every((u) => new URL(u).origin === new URL(url).origin));
  assert.ok(md.indexOf("/api/events?q=") < md.indexOf("mcp add"), "searching comes before installing");
});

test("the ticket icons and the share image for each language ship in the static build", (t) => {
  const { output, read } = build(t);
  const bytes = file => readFileSync(join(output, file));
  function png(file, width, height) {
    const data = bytes(file);
    assert.equal(data.toString("ascii", 1, 4), "PNG", file);
    assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [width, height], file);
  }
  assert.match(read("favicon.svg"), /viewBox="0 0 16 16"/);
  const ico = bytes("favicon.ico");
  assert.equal(ico.readUInt16LE(2), 1);
  assert.deepEqual(Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i]), [16, 32, 48]);
  png("apple-touch-icon.png", 180, 180);
  for (const { src, sizes, type } of JSON.parse(read("site.webmanifest")).icons) {
    if (type === "image/png") png(src, ...sizes.split("x").map(Number));
    else assert.equal(src, "/favicon.svg");
  }
  for (const [lang, home, agenda, image] of [
    ["es", "", "eventos/", "og.png"], ["en", "en/", "en/events/", "og-en.png"],
  ]) {
    png(image, 1200, 630);
    for (const path of [home, agenda]) {
      const head = read(path + "index.html").split("</head>")[0];
      assert.ok(head.includes(`<html lang="${lang}"`));
      assert.ok(head.includes(`property="og:image" content="${SITE}/${image}?v=2"`));
      for (const file of ["favicon.ico", "favicon.svg", "apple-touch-icon.png", "site.webmanifest"])
        assert.ok(head.includes(`href="/${file}"`), path + file);
    }
  }
  assert.notDeepEqual(bytes("og.png"), bytes("og-en.png"));
});

const template = '<!-- facts --><!-- examples --><span data-stars hidden></span>';
const event = { type: "meetup", city: "Bilbao", start: "2027-01-03T19:00:00+01:00",
  title: "Meetup", url: "https://example.com/meetup" };
const now = Date.parse("2027-01-03T17:00:00Z");
const visibleText = html => html.replace(/<[^>]+>/g, "");

test("crawlers can reach both canonical homepages and their language alternatives", (t) => {
  const { read } = build(t);
  const index = JSON.parse(read("api/v1/events.json"));
  const urls = { es: SITE + "/", en: SITE + "/en/" };
  assert.deepEqual(read("robots.txt").trim().split(/\n+/), ["User-agent: *", "Allow: /", "Sitemap: " + SITE + "/sitemap.xml"]);
  const xml = read("sitemap.xml");
  assert.match(xml, /xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9"/);
  assert.match(xml, /xmlns:xhtml="http:\/\/www.w3.org\/1999\/xhtml"/);
  const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => m[1]);
  for (const [lang, url] of Object.entries(urls)) {
    const entry = entries.find(s => s.includes(`<loc>${url}</loc>`));
    assert.match(entry, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    const html = read(lang === "es" ? "index.html" : "en/index.html");
    const head = html.split("</head>")[0];
    assert.ok(head.includes(`<link rel="canonical" href="${url}">`));
    const description = head.match(/<meta name="description" content="([^"]+)"/)[1];
    assert.match(description, lang === "es" ? /España/ : /Spain/);
    for (const [code, href] of Object.entries(urls)) {
      const alternate = `rel="alternate" hreflang="${code}" href="${href}"`;
      assert.ok(entry.includes("<xhtml:link " + alternate));
      assert.ok(head.includes("<link " + alternate));
    }
    const site = JSON.parse(head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(site["@context"], "https://schema.org");
    assert.equal(site["@type"], "WebSite");
    assert.equal(site.name, "Spain Tech Events");
    assert.equal(site.url, urls.es);
    assert.deepEqual(site.inLanguage, ["es", "en"]);
    assert.doesNotMatch(html, /"@type"\s*:\s*"Event"/);
  }
  const guide = read("llms.txt");
  assert.match(guide, /^# Spain Tech Events\n/);
  assert.ok(guide.includes(SITE + "/mcp"));
  assert.doesNotMatch(guide, /connector|mcp add|mcpServers/i);
  assert.ok(guide.includes(`${index.events.filter(e => !e.training).length} events and ${index.communities.length} communities`));
});

test("the approved homepage links the agenda in its footer, and the notices credit all six open lists", () => {
  const es = readFileSync("web/index.html", "utf8"), notices = readFileSync("data/NOTICES.md", "utf8");
  for (const [i, html] of [es, english(es)].entries()) {
    const source = html.split("<footer>")[1];
    assert.ok(source.includes(`href="${i ? "/en/events/" : "/eventos/"}"`));
    assert.match(source, /spain-tech-events\/blob\/main\/docs\/sources\.md"/);
    assert.doesNotMatch(source, /notices\.txt|madrid|barcelona|hackathons/i);
  }
  for (const domain of ["saraoia.com", "digest.hackbarna.com", "eventos.wiki", "techconf.es", "developers.events", "confs.tech"])
    assert.ok(notices.includes(domain), domain);
});

test("site discovery separates courses in both index formats", () => {
  const index = { generated_at: "2027-01-03T19:00:00Z", events: [event, { ...event, training: true }], communities: [{}] };
  assert.match(llms(index), /1 event and 1 community/);
  index.count = 2;
  index.counts = { events: 0, training: 2 };
  assert.match(llms(index), /0 events and 1 community/);
  assert.match(visibleText(landing(template, index, { now })), /^0 eventos y 1 comunidad/);
});

test("the homepage counts the snapshot, omitting only flagged courses from the total", () => {
  const data = { events: [event, { ...event, title: "Curso" }], communities: [{}] };
  const before = landing(template, data, { now, stars: 9 });
  assert.match(visibleText(before), /^2 eventos y 1 comunidad/);
  assert.match(visibleText(english(before)), /^2 events and 1 community/);
  assert.match(before, /data-stars hidden/);
  data.events[1].training = true;
  const after = landing(template, data, { now, stars: 10 });
  assert.match(visibleText(after), /^1 evento y 1 comunidad/);
  assert.match(visibleText(english(after)), /^1 event and 1 community/);
  assert.match(english(after), /data-stars="10">10</);
  assert.equal(visibleText(landing(template, { events: [], communities: [] }, { now })), "0 eventos y 0 comunidades");
});

test("samples are inert, unique, escaped, future events with a public link", () => {
  const omitted = [
    { start: "2027-01-03T18:00+01:00" }, { start: "2026-10-28" }, { start: "2027-02-29" },
    { training: true }, { title: "Curso de datos" }, { url: "https://example.com/curso/web" },
    { type: "course", free: true }, { url: "javascript:alert(1)" }, { online: true },
    { registration: "closed" }, { spots_left: 0 }, { via: "offline" }, { last_seen: "2027-01-02" },
  ].map(fields => ({ ...event, ...fields }));
  const index = { events: omitted, generated_at: "2027-01-03T12:00Z", sources: { offline: { stale: true } } };
  assert.doesNotMatch(landing(template, index, { now }), /class="exchange"/);
  index.events.push({ ...event, free: true, title: "AI & <web>", city: 'A "B" <C>',
    register_url: "https://example.org/signup?a=1&b=2" });
  const html = landing(template, index, { now });
  for (const page of [html, english(html)]) {
    assert.equal(page.match(/class="exchange"/g).length, 1);
    assert.ok(page.includes(`data-until="${Date.parse(event.start)}" inert`));
    assert.match(page, /AI &#38; &#60;web&#62;/);
    assert.match(page, /A &#34;B&#34; &#60;C&#62;/);
    assert.match(page, /href="https:\/\/example.org\/signup\?a=1&#38;b=2"/);
    assert.match(page, /19:00/);
  }
  assert.doesNotMatch(landing(template, index, { now: Date.parse(event.start) }), /class="exchange"/);
});

test("date-only samples expire at midnight in the venue's time zone", () => {
  for (const [region, start, utc] of [
    ["MD", "2027-01-07", "2027-01-06T23:00Z"], ["MD", "2027-07-07", "2027-07-06T22:00Z"],
    ["CN", "2027-01-07", "2027-01-07T00:00Z"], ["CN", "2027-07-07", "2027-07-06T23:00Z"],
  ]) {
    const index = { events: [{ ...event, region, start }] };
    const expires = Date.parse(utc);
    const before = landing(template, index, { now: expires - 1 });
    assert.ok(before.includes(`data-until="${expires}"`));
    assert.doesNotMatch(before, /a las/);
    assert.doesNotMatch(landing(template, index, { now: expires }), /class="exchange"/);
  }
});

test("the FAQ contains native disclosures with Spanish and English questions and answers", () => {
  const html = readFileSync("web/index.html","utf8");
  const faq = html.match(/<section id="faq"[^>]*>([\s\S]+?)<\/section>/)[1];
  const details = [...faq.matchAll(/<details>([\s\S]+?)<\/details>/g)];
  assert.equal(details.length,7);
  assert.match(faq, /href="\/\.well-known\/skills\/spain-tech-events\/SKILL\.md"/, "how to install it, for whoever asks");
  for (const [,item] of details) {
    assert.match(item, /<summary data-en="[^"]+">[^<]+<\/summary>/);
    assert.match(item, /<p(?:>| )(?:<span )?data-en="[^"]+">[^<]+/);
  }
});

test("GitHub stars include zero, omit malformed counts and stay cacheable during an outage", async (t) => {
  for (const count of [0,1,14520,-1,2.7,"7",null]) {
    const value = await githubStars(async () => Response.json({ stargazers_count:count }));
    assert.equal(value,Number.isSafeInteger(count) && count >= 0 ? count : null);
  }
  assert.equal(await githubStars(async () => { throw new Error("offline"); }),null);
  const { mock } = t.mock.method(globalThis,"fetch",async () => Response.json({ stargazers_count:0 }));
  const healthy = await stars.fetch();
  assert.equal(mock.calls[0].arguments[0],"https://api.github.com/repos/pugarte7/spain-tech-events");
  assert.deepEqual(await healthy.json(),{stars:0});
  assert.match(healthy.headers.get("cache-control"),/s-maxage=120/);
  mock.mockImplementation(async () => new Response(null,{status:403}));
  const rateLimited = await stars.fetch();
  assert.deepEqual(await rateLimited.json(),{stars:null});
  assert.match(rateLimited.headers.get("cache-control"),/s-maxage=60/);
});

test("shared links call MCP by id and never fall back to listing all events", async () => {
  const group = { id:"cb-0123456789ab", name:"Tech group", url:"https://example.com/group" };
  const data = { events:[item], communities:[group], generated_at:"2027-03-26T12:00Z" };
  const requests = [];
  const send = async (path, req) => {
    assert.equal(path, "/mcp");
    const msg = JSON.parse(req.body);
    requests.push(msg.params);
    return Response.json(await respond(data, msg, { now:new Date(data.generated_at) }));
  };
  const query = (search) => lookup(new URLSearchParams(search), send);
  for (const invalid of ["","event=","event=invalid","community=  ", "event=find_events"]) assert.equal(await query(invalid),null);
  assert.equal(requests.length,0);
  assert.equal((await query("event=" + item.id)).record.title, item.title);
  assert.equal((await query("community=" + group.id)).record.name, group.name);
  assert.deepEqual(requests, [
    { name:"find_events", arguments:{id:item.id,limit:"1"} },
    { name:"find_communities", arguments:{id:group.id,limit:"1"} },
  ]);
  assert.equal(await query("event=0123456789"),null);
  data.events = [{...item, also_ids:["0123456789"]}];
  assert.equal((await query("event=0123456789")).record.id,item.id);
  await assert.rejects(lookup(new URLSearchParams("event=" + item.id), async () => new Response("",{status:503})));
});

test("individual event dates are stable across DST and calendar boundaries", () => {
  assert.equal(shift("2027-03-28", 1), "2027-03-29");
  assert.equal(shift("2028-02-28", 1), "2028-02-29");
  assert.equal(endDay({end:"2027-03-29T00:00:00+02:00"}), "2027-03-28");
  for (const invalid of ["2026-02-29", "bad", "2026-13-01", null]) assert.equal(validDay(invalid), false);
});

const item = { id:"1234567890", date:"2027-03-28", start:"2027-03-28", end:"2027-03-29",
  title:"Datos, web; Bilbao\r\nATTENDEE:test " + "🇪🇸á".repeat(36), source:"test", url:"https://example.com/meet",
  city:"Bilbao", type:"meetup", topics:[], keywords:[] };

test("downloaded invites escape text, fold by UTF-8 bytes and include the final event day", () => {
  const ics = invite(item);
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.doesNotMatch(ics, /\r\nATTENDEE:/);
  assert.ok(ics.replaceAll("\r\n ", "").includes("SUMMARY:Datos\\, web\\; Bilbao\\nATTENDEE:test " + "🇪🇸á".repeat(36)));
  assert.match(ics, /DTSTART;VALUE=DATE:20270328\r\nDTEND;VALUE=DATE:20270330/);
  const timed = invite({ ...item, start:"2027-03-28T15:00:00+02:00", end:"2027-03-28T16:30:00+02:00", online:true });
  assert.match(timed, /DTSTART:20270328T130000Z\r\nDTEND:20270328T143000Z\r\nLOCATION:Online/);
  assert.match(invite({ ...item, start:"2027-03-28T15:00:00+02:00" }), /DTEND;VALUE=DATE:20270330/);
});

test("offline reports can count the whole snapshot without lifting MCP pagination limits", () => {
  const env = { now:new Date("2027-03-27T18:00Z") };
  const index = { events:Array.from({ length:62 }, (_,i) => ({ ...item, id:String(i).padStart(10,"0") })) };
  const api = findEvents(index, { limit:500, all:true }, env);
  assert.deepEqual([api.events.length,api.next_offset], [40,40]);
  const report = findEvents(index, {}, { ...env, all:true });
  assert.equal(report.events.length, 62);
  assert.equal(report.next_offset, undefined);
});

test("the privacy page is in both languages, linked from every page, and true to what the pages load", (t) => {
  const output = mkdtempSync(join(tmpdir(), "ste-build-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  execFileSync(process.execPath, ["scripts/site.mjs", output]);
  const page = (path) => readFileSync(join(output, path, "index.html"), "utf8");
  const es = page("privacidad"), en = page("en/privacy");
  assert.match(page("."), /<a href="\/privacidad\/">Privacidad<\/a>|<a href="\/privacidad\/" data-en="Privacy">Privacidad<\/a>/);
  assert.match(page("en"), /<a href="\/en\/privacy\/">Privacy<\/a>/);
  for (const html of [es, en]) {
    assert.match(html, /hreflang="es" href="https:\/\/spaintechevents\.com\/privacidad\/"/);
    assert.match(html, /hreflang="en" href="https:\/\/spaintechevents\.com\/en\/privacy\/"/);
    assert.ok(html.includes('href="/notices.txt"'));
    assert.ok(html.includes('href="https://x.com/pugarte7"'));
    assert.ok(html.includes('href="https://github.com/pugarte7/spain-tech-events/issues"'));
    assert.doesNotMatch(html, /mailto:|[\w.+-]+@[\w.-]+\.[a-z]+/i);
    assert.equal(html.match(/<h1>/g).length, 1);
    assert.match(html, /doce meses|twelve months/, "Claude's directory asks how long the data is kept");
    assert.match(html, /clave cambia cada cuatro semanas|key changes every four weeks/, "what api/_callers.js does");
  }
  assert.equal(es.match(/<h2>/g).length, en.match(/<h2>/g).length);
  const count = readFileSync(join(output, "count.js"), "utf8");
  assert.match(count, /^if \(location\.hostname === "spaintechevents\.com" && !navigator\.globalPrivacyControl/m);
  assert.match(count, /cookieless_mode: "always", disable_session_recording: true/);
  for (const path of [".", "en", "tarjetas", "privacidad", "en/privacy", "eventos/madrid", "en/hackathons"]) assert.match(page(path), /<script src="\/count\.js"/, path);
});
