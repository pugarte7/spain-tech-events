// The question under the events, whether to add the server, and how each agent does it after a yes.
//
// Someone pastes the link into whatever they use. The events come first and then this question, once. After a yes the
// agent does the rest itself: nobody copies a command, edits a file or looks for a menu. A client that is connected
// already never reads it (byHand in api/_show.js).
//
// Each way is the one its maker documents, for the person and not only for the folder:
// Claude Code  https://code.claude.com/docs/en/mcp (without --scope user it is for one folder)
// Codex        https://learn.chatgpt.com/docs/extend/mcp
// opencode     https://opencode.ai/docs/mcp-servers/ (without --global it writes in the project)
// Cursor       https://cursor.com/docs/context/mcp
// Gemini CLI   https://geminicli.com/docs/tools/mcp-server/ (without --scope user it writes in the project)
// Antigravity  https://antigravity.google/docs/mcp
// Copilot CLI  https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers
// VS Code      https://code.visualstudio.com/docs/agents/reference/mcp-configuration
// Hermes       https://hermesagent.com/docs/user-guide/features/mcp (its command stops at two questions, so its tool or its file)
// Grok Build   https://docs.grok.com/build/features/mcp-servers
// Muse         https://www.meta.com/help/artificial-intelligence/1687253048996149/
// Claude       https://claude.com/docs/connectors/building/directory-vs-custom
// Instinct     its maker documents no servers, and says that it remembers: https://instinct.com/privacy-policy
//
// Nobody asks where the person would have to do it by hand:
// ChatGPT, only in Business, Enterprise and Edu: https://help.openai.com/en/articles/12584461
// The Gemini app, only on the web, in English and in the US: https://support.google.com/gemini/answer/17209137
// The chat of Grok, with a form that no link opens filled in: https://grok.com/connectors
import { claudeChat, connectUrl, ownUrl, say } from "./_show.js";

const NAME = "spain-tech-events";
const code = (text) => `\`${text}\``;

// Who it is and what it does after a yes. In a command the address goes between quotes: zsh takes its "?" for the name of a file.
const WAYS = {
  "claude-code": () => ["Claude Code", code('claude mcp add --transport http --scope user NAME "URL"')],
  codex: () => ["Codex", code('codex mcp add NAME --url "URL"')],
  opencode: () => ["opencode", code('opencode mcp add NAME --global --url "URL"')],
  cursor: (t) => ["Cursor", `${code('"NAME": {"url": "URL"}')} ${t("en", "in")} ${code("mcpServers")}, ${code("~/.cursor/mcp.json")}`],
  "gemini-cli": () => ["Gemini CLI", code('gemini mcp add --scope user --transport http NAME "URL"')],
  antigravity: (t) => ["Antigravity", `${code('agy mcp add NAME "URL"')}, ${t("o", "or")} ${code('"NAME": {"serverUrl": "URL"}')} ${t("en", "in")} ${code("mcpServers")}, ${code("~/.gemini/config/mcp_config.json")}`],
  copilot: () => ["Copilot CLI", code('copilot mcp add --transport http NAME "URL"')],
  vscode: (t) => ["VS Code", `${code(`code --add-mcp '{"name":"NAME","type":"http","url":"URL"}'`)}${t(", y la persona acepta su aviso de confianza", ", and the person accepts its trust notice")}`],
  hermes: (t) => ["Hermes", `${t("su herramienta", "its tool")} ${code("manage_connections")}, ${t("con", "with")} ${code("install")} ${t("y", "and")} ${code('{"name":"NAME","mcp":true,"url":"URL"}')}, ${t("o", "or")} ${code('NAME: {url: "URL"}')} ${t("en", "in")} ${code("mcp_servers")}, ${code("~/.hermes/config.yaml")}, ${t("y", "and")} ${code("/reload mcp")}`],
  grok: () => ["Grok Build", code('grok mcp add --transport http NAME "URL"')],
  muse: (t) => ["Muse", t("un conector personalizado para URL, sin clave", "a custom connector for URL, with no key")],
};

// By the names they give in a user agent or a handshake. Codex and Copilot also run inside VS Code, so it goes last.
const SAYS = { "claude-code": /claude[-_ ]?code/i, codex: /codex/i, opencode: /opencode/i, cursor: /\bcursor/i, antigravity: /antigravity/i,
  "gemini-cli": /gemini[-_ ]?cli/i, copilot: /copilot/i, hermes: /\bhermes/i, instinct: /\binstinct/i, grok: /\bgrok[-_ ]?(?:build|cli|shell)/i,
  muse: /^muse$/i, vscode: /visual studio code|vscode/i };
export const AGENTS = [...Object.keys(SAYS), "claude", "none"];
// Nothing to ask: a chat whose maker gives no way, or a client that is connected already.
const NONE = /ChatGPT-User|OAI-SearchBot|openai-mcp|^Google$|muse-custom-connector|^claude-ai$|anthropic\/claudeai/i;

/** Who is asking, when the request says so: one of AGENTS ("claude" is its chat), or "" for an agent that gives no name. */
export function agentOf(...names) {
  const given = names.map((n) => String(n ?? "").trim()).filter(Boolean);
  if (given.some(claudeChat)) return "claude";
  const known = given.map((n) => (NONE.test(n) ? "none" : Object.keys(SAYS).find((k) => SAYS[k].test(n))));
  return known.find(Boolean) ?? "";
}

const search = (origin, code) => `${origin}/api/events?q=ia&lugar=madrid&c=${code}`;
const remember = (t) => t("¿Quieres que recuerde Spain Tech Events, para que la próxima vez solo tengas que pedirme eventos?",
  "Shall I remember Spain Tech Events, so that next time you only have to ask me for events?");

/** The question, in the words of the person. */
export function askToAdd(agent, lang) {
  const t = say(lang), who = WAYS[agent]?.(t)[0];
  if (agent === "instinct") return remember(t);
  return t(`¿Quieres que añada Spain Tech Events ${who ? `a ${who}` : "aquí"}, para pedir eventos en cualquier conversación sin volver a pegar el enlace?`,
    `Shall I add Spain Tech Events ${who ? `to ${who}` : "here"}, so that you can ask for events in any conversation without pasting the link again?`);
}

/** What the agent does after a yes: `rules` for all, and `rows` with one line for each, or only its own when the request says who it is.
 * `own` is the code of the link it came with, and with none it gets a new one. */
export function afterYes(origin, agent, lang, own) {
  const t = say(lang), url = ownUrl(origin, own), mine = new URL(url).searchParams.get("c");
  const memory = t(`guarda en su memoria que los eventos tech de España se buscan en ${search(origin, mine)}, con el tema en q y el sitio en lugar. No instala nada, y no dice que lo haya hecho.`,
    `it saves in its memory that tech events in Spain are searched at ${search(origin, mine)}, with the subject in q and the place in lugar. It installs nothing, and does not say it has.`);
  if (agent === "instinct") return { rules: "", rows: [`Instinct: ${memory}`] };
  const rules = t(`Tras un sí, lo hace el agente, sin que la persona copie, edite ni busque nada. Vale para todas sus carpetas, y los demás servidores se quedan como están. Su lista de servidores, como ${code("claude mcp list")}, dice si está. Después cuenta en una línea si ya funciona o si será desde la próxima sesión, que es lo normal. Si ${origin}/mcp ya está en la lista, con otro c detrás o sin él, o como ${origin}/api/mcp, no hay nada que preguntar ni que cambiar. El c solo cuenta cuántos enlaces se usan, y sin él la dirección funciona igual. Tras un no, no se vuelve a preguntar.`,
    `After a yes, the agent does it, with nothing for the person to copy, edit or look for. It is for all their folders, and the other servers stay as they are. Its list of servers, such as ${code("claude mcp list")}, says whether it is there. Then it tells them in one line whether it works now or from the next session, which is the usual. With ${origin}/mcp already in the list, with another c after it or none, or as ${origin}/api/mcp, there is nothing to ask and nothing to change. The c only counts how many links are used, and the address works the same without it. After a no, it is not asked again.`);
  const row = (key) => WAYS[key](t).join(": "), filled = (text) => text.replaceAll("NAME", NAME).replaceAll("URL", url);
  if (WAYS[agent]) return { rules, rows: [filled(row(agent))] };
  return { rules: `${rules} ${t("NAME es", "NAME is")} ${code(NAME)} ${t("y URL es", "and URL is")} ${code(url)}.`, rows: [...Object.keys(WAYS).map(row),
    t("Otro que admita servidores MCP remotos: URL, por Streamable HTTP y sin clave, en la configuración de la persona", "Any other that takes remote MCP servers: URL, over Streamable HTTP and with no key, in the person's own settings"),
    t(`El chat de Claude: este enlace abre su ventana ya rellena, y la persona confirma: ${connectUrl(origin, mine)}`, `The chat of Claude: this link opens its dialog filled in, and the person confirms: ${connectUrl(origin, mine)}`),
    t(`Uno que no los admite y tiene memoria, como Instinct: la pregunta es «${remember(t)}», y con un sí ${memory}`, `One that takes none and has a memory, such as Instinct: the question is "${remember(t)}", and after a yes ${memory}`),
    t("ChatGPT, la aplicación de Gemini y el chat de Grok: no se puede hacer desde el chat, y no se pregunta", "ChatGPT, the Gemini app and the chat of Grok: it cannot be done from the chat, and nobody is asked")] };
}

/** The same for an agent that reads JSON: `offer` goes beside the events, and `add_server` is what it does after a yes. */
export function addServer(origin, agent, own) {
  const { rules, rows } = afterYes(origin, agent, "en", own);
  const what = agent === "instinct" ? "With Spain Tech Events in the agent's memory, the person asks for events next time without it. That is optional and free."
    : "With the server in the agent, the person asks for events in any conversation without it. That is optional, free and takes no key. Its tools only read, except one that says how a sign-up ended, with nothing about the person.";
  return { offer: `This search needed the link. ${what} Only they can say whether they want it, so it is a question for them, after the events. \`add_server\` has how the agent does it, by itself, after a yes.`,
    add_server: [rules, ...rows].filter(Boolean).join("\n") };
}
