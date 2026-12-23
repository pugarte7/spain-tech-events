import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { endDay, findEvents, validDay } from "../api/_discovery.js";
import { invite, shift } from "../web/calendar.js";
import { lookup } from "../web/listing.js";
import mcp, { respond } from "../api/mcp.js";
import stars, { githubStars } from "../api/stars.js";

test("the setup page has one MCP link, one rotating agent slot and a discoverable skill", async (t) => {
  const output = mkdtempSync(join(tmpdir(), "ste-build-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  execFileSync(process.execPath, ["scripts/site.mjs", output]);
  const read = (file) => readFileSync(join(output, file), "utf8");
  assert.equal(read("api/v1/events.json"), readFileSync("data/events.json", "utf8"));
  assert.deepEqual(readdirSync(join(output,"api")), ["v1"]);
  assert.ok(!readdirSync(output).includes("shared"));
  const html = read("index.html");
  const url = "https://spaintechevents.com/mcp";
  assert.equal(html.split(url).length,2);
  assert.doesNotMatch(html, /role="tab|mcp add|mcpServers/);
  const [lead, rest] = html.split('<div class="connect">');
  const clients = [...lead.matchAll(/<img src="\/agents\/[^"]+" alt="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(clients, ["Instinct","Claude Code","Codex","Cursor","Hermes","Grok","Muse"]);
  assert.doesNotMatch(rest, /src="\/agents\//);
  for (const [,file] of html.matchAll(/(?:src|href)="\/(agents\/[^"]+|fonts\/[^"]+)"/g))
    assert.ok(readFileSync(join(output,file)).length > 0, file);
  assert.match(html, /id="github" href="https:\/\/github\.com\/pugarte7\/spain-tech-events"/);
  assert.match(html, /id="motion"/);
  assert.doesNotMatch(html, /<article|id="(agenda|filters|results)"|type="search"/);
  assert.match(html, /data-stars/);
  assert.doesNotMatch(read("app.js"), /fetch\((?!"\/api\/stars")|events\.json|localStorage|mcp add|mcpServers/);
  assert.ok(read("listing.js").length);
  assert.match(html, /property="og:image" content="https:\/\/spaintechevents\.com\/og\.png"/);
  assert.ok(readFileSync(join(output,"og.png")).length > 0);
  const response = await mcp.fetch(new Request(url, { headers: { accept: "text/event-stream" } }));
  assert.equal(response.status,405);
  const about = await response.json();
  const [skill] = JSON.parse(read(".well-known/skills/index.json")).skills;
  assert.equal(skill.name,about.server.name);
  assert.equal(about.skill,new URL("/.well-known/skills/" + skill.name + "/SKILL.md",url).href);
  const md = read(new URL(about.skill).pathname);
  assert.equal(md,readFileSync("skills/spain-tech-events/SKILL.md","utf8"));
  assert.ok(md.includes(skill.description));
  assert.ok(clients.every(name => md.includes(name)));
  assert.deepEqual([...new Set(md.match(/https:\/\/[^\s"`]+/g))],[url]);
});

test("the FAQ contains native disclosures with Spanish and English questions and answers", () => {
  const html = readFileSync("web/index.html","utf8");
  const faq = html.match(/<section id="faq"[^>]*>([\s\S]+?)<\/section>/)[1];
  const details = [...faq.matchAll(/<details>([\s\S]+?)<\/details>/g)];
  assert.equal(details.length,7);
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
  assert.deepEqual([api.events.length,api.next_offset], [50,50]);
  const report = findEvents(index, {}, { ...env, all:true });
  assert.equal(report.events.length, 62);
  assert.equal(report.next_offset, undefined);
});
