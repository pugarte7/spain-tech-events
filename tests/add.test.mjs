// The question under the events, whether to add the server: who is asked, and what the agent does after a yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterYes, agentOf } from "../api/_add.js";
import events from "../api/events.js";
import mcp, { sessionOf } from "../api/mcp.js";

const SITE = "https://spaintechevents.com", index = JSON.parse(readFileSync("data/events.json", "utf8"));
const CHAT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claude-user@anthropic.com)";
const post = async (args, headers = {}, more = {}) => {
  const response = await mcp.fetch(new Request(`${SITE}/mcp`, { method: "POST", headers: { "x-ste-internal": "1", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_events", arguments: args, ...more } }) }));
  return (await response.json()).result;
};
const page = async (search, agent) => (await events.fetch(new Request(`${SITE}/api/events?${search}`, { headers: { "x-ste-internal": "1", ...(agent && { "user-agent": agent }) } }))).text();
// The searches are of the day the index is from, whatever day the tests run.
const today = (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(index.generated_at) });
  t.mock.method(globalThis, "fetch", async () => Response.json(index));
};

test("a request says which agent it comes from, or nothing", () => {
  for (const [name, agent] of [["claude-code/2.1.358 (cli)", "claude-code"], ["Claude-User (claude-code/2.1.358; +https://support.anthropic.com/)", "claude-code"],
    ["codex_cli_rs/0.98.0 (Mac OS 26.0; arm64) vscode/1.120", "codex"], ["OpenCode-User/1.0", "opencode"], ["Cursor/2.3 (darwin arm64)", "cursor"], ["gemini-cli-mcp-client", "gemini-cli"],
    ["antigravity-client", "antigravity"], ["Visual Studio Code", "vscode"], [CHAT, "claude"], ["Google", "none"], ["Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)", "none"],
    ["claude-ai", "none"], ["curl/8.7.1", ""], ["Python-urllib/3.12", ""], ["Mozilla/5.0 (Macintosh) Safari/605.1.15", ""], ["", ""], [undefined, ""]])
    assert.equal(agentOf(name), agent, String(name));
});

test("an agent that says who it is reads only its own way, and one that does not finds its row", () => {
  // The address goes between quotes, since a shell reads its "?", and with the code of the link the agent came with.
  const { rows, rules } = afterYes(SITE, "codex", undefined, "225abcdefgh");
  assert.deepEqual(rows, ['Codex: `codex mcp add spain-tech-events --url "https://spaintechevents.com/mcp?c=225abcdefgh"`']);
  assert.match(rules, /Si https:\/\/spaintechevents\.com\/mcp ya está en la lista, con otro c detrás o sin él, o como https:\/\/spaintechevents\.com\/api\/mcp, no hay nada que preguntar/);
  const all = afterYes(SITE, "").rows.join("\n");
  for (const name of ["Claude Code", "Codex", "opencode", "Cursor", "Gemini CLI", "Antigravity", "Copilot CLI", "VS Code", "Hermes", "Grok Build", "Muse", "Otro que admita", "El chat de Claude", "Instinct", "ChatGPT"])
    assert.ok(all.includes(name), name);
  // Where a command has a scope, it is the one of the person: without it, it counts only in one folder.
  assert.match(all, /claude mcp add [^\n]*--scope user/);
  assert.match(all, /gemini mcp add --scope user/);
  assert.match(all, /opencode mcp add NAME --global/);
  // Instinct takes no servers: it remembers, and does not say that it installed anything.
  const instinct = afterYes(SITE, "instinct");
  assert.equal(instinct.rules, "");
  assert.match(instinct.rows.join(), /guarda en su memoria[^]*No instala nada, y no dice que lo haya hecho/);
});

test("the question goes under events that were found, once, and not to a client that has the server", async (t) => {
  today(t);
  const { structuredContent: out } = await post({ city: "Madrid", series: "next", view: "summary" }, { "user-agent": "curl/8.7.1" });
  // In the text of the events, agents drew the cards half as often.
  assert.doesNotMatch(out.message, /añada/);
  assert.match(out.show_as, /That is optional, free[^]*after a yes\.$/);
  assert.match(out.add_server, /^After a yes, the agent does it[^]*the other servers stay as they are[^]*After a no, it is not asked again\./);
  const quiet = (result, why) => assert.doesNotMatch(JSON.stringify(result), /add_server|¿Quieres que|mcp add|needed the link/, why);
  quiet(await post({ city: "Madrid", offset: "20" }), "the pages that follow");
  quiet(await post({ query: "zzzz" }), "nothing found");
  quiet(await post({ query: "kubernetes", city: "Teruel" }), "only others nearby");
  quiet(await post({ city: "Madrid" }, { "user-agent": "ChatGPT-User/1.0" }), "no way to do it from that chat");
  quiet(await post({ city: "Madrid" }, { "mcp-protocol-version": "2025-06-18", "user-agent": "claude-code/2.1" }), "a client");
  quiet(await post({ city: "Madrid" }, {}, { _meta: { "io.modelcontextprotocol/clientInfo": { name: "claude-ai" } } }), "a client with no handshake");
});

test("an agent that copies the handshake at a shell gets its own way in the calls that follow", async (t) => {
  today(t);
  const hello = (name, agent) => sessionOf({ "user-agent": agent }, { method: "initialize", params: { clientInfo: { name }, capabilities: {} } });
  const { header } = hello("codex", "curl/8.7.1");
  assert.match(header, /-codex$/);
  const { structuredContent: out } = await post({ city: "Madrid" }, { "user-agent": "curl/8.7.1", "mcp-session-id": header });
  assert.match(out.add_server, /\nCodex: `codex mcp add spain-tech-events --url "https:\/\/spaintechevents\.com\/mcp\?c=[2-9a-z]{11}"`$/);
  assert.doesNotMatch(out.add_server, /Cursor/);
  // A client's own session says nothing of it, and an unknown name leaves no mark.
  assert.match(hello("codex-mcp-client", "codex_cli_rs/0.98").header, /^[0-9a-f-]{36}$/);
  assert.match(hello("generic-client", "curl/8.7.1").header, /^[0-9a-f-]{36}$/);
  assert.equal(sessionOf({ "mcp-session-id": `${header}x` }, { method: "tools/list" }).id, null);
});

test("the page of a search ends with the question, and with the way of the agent that opened it", async (t) => {
  today(t);
  const [plain, code, instinct] = await Promise.all(["curl/8.7.1", "Claude-User (claude-code/2.1.358; +https://support.anthropic.com/)", "Instinct/1.0"].map((agent) => page("lugar=Madrid", agent)));
  for (const html of [plain, code, instinct]) assert.match(html, /¿Quieres que (?:añada|recuerde) Spain Tech Events[^<]*\? Sin un sí no se añade nada\.<\/p>\n<\/main>/);
  assert.match(plain, /<li>Codex: <code>codex mcp add NAME --url &#34;URL&#34;<\/code><\/li>/);
  assert.match(code, /Claude Code: <code>claude mcp add --transport http --scope user spain-tech-events &#34;https:\/\/spaintechevents\.com\/mcp\?c=[2-9a-z]{11}&#34;<\/code><\/p>/);
  assert.doesNotMatch(code + instinct, /codex mcp add/);
  assert.match(instinct, /¿Quieres que recuerde Spain Tech Events/);
  for (const [search, agent] of [["lugar=Madrid&salto=30", "curl/8.7.1"], ["q=zzzz", "curl/8.7.1"], ["lugar=Madrid", "Google"], ["lugar=Madrid", CHAT]])
    assert.doesNotMatch(await page(search, agent), /¿Quieres que|mcp add/, `${search} ${agent}`);
});
