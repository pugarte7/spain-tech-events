// The connection page needs neither the daily index nor a working MCP session.
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const en = query.get("lang") === "en";
const t = (es, english) => en ? english : es;
document.documentElement.lang = t("es", "en");

const language = $("language");
language.textContent = t("English", "Español");
language.lang = t("en", "es");
const alternate = new URL(location.href);
if (en) alternate.searchParams.delete("lang");
else alternate.searchParams.set("lang", "en");
language.href = alternate;
language.hidden = false;
$("tools").textContent = t("Herramientas", "Tools");

if (query.has("event") || query.has("community")) {
  $("setup").hidden = true;
  $("listing").hidden = false;
  $("home").href = t("/", "/?lang=en");
  $("result").textContent = t("Consultando el MCP…", "Checking the MCP server…");
  const { listing } = await import("./listing.js");
  await listing($("result"), query, t);
} else {
  setup();
}

function setup() {
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  const endpoint = local ? location.origin + "/mcp" : $("value").textContent;
  const serverName = local ? "spain-tech-events-local" : "spain-tech-events";
  const terminal = t("Ejecuta este comando en la terminal.", "Run this command in your terminal.");
  const configs = {
    url: [endpoint, t("Pega esta URL en la configuración MCP de tu agente.", "Paste this URL into your agent’s MCP settings.")],
    codex: [`codex mcp add ${serverName} --url ${endpoint}`, terminal, "https://developers.openai.com/codex/mcp/"],
    claude: [`claude mcp add --transport http ${serverName} ${endpoint}`, terminal, "https://code.claude.com/docs/en/mcp"],
    cursor: [JSON.stringify({ mcpServers: { [serverName]: { url: endpoint } } }, null, 2),
      t("Añade el servidor a ~/.cursor/mcp.json.", "Add the server to ~/.cursor/mcp.json."), "https://cursor.com/docs/context/mcp"],
  };
  const prompts = t([
    "Busca tres hackathons en España y dime cómo inscribirme.",
    "Encuentra comunidades de IA en Valencia y dime cuándo se reúnen.",
    "¿Qué conferencias en España aún aceptan ponencias?",
    "Busca los próximos TEDx en Barcelona y comprueba si quedan plazas.",
  ], [
    "Find three hackathons in Spain and tell me how to sign up.",
    "Find AI communities in Valencia and tell me when they meet.",
    "Which conferences in Spain are still accepting talk proposals?",
    "Find upcoming TEDx events in Barcelona and check availability.",
  ]);

  $("lead").textContent = t("Encuentra eventos y comunidades tech en España desde tu agente de IA.",
    "Find tech events and communities in Spain from your AI agent.");
  const tabs = [...$("clients").children];
  $("clients").setAttribute("aria-label", t("Cómo conectar el MCP","Connect to the MCP server"));
  $("guide").firstChild.textContent = t("Guía ", "Guide ");
  const copy = $("copy"), prompt = $("prompt");
  const idle = t("Copiar", "Copy");
  const reset = (button) => {
    clearTimeout(button.timer);
    button.querySelector("use").setAttribute("href", "#copy-icon");
    if (button === copy) copy.querySelector("span").textContent = idle;
    $("message").textContent = "";
  };
  async function copyText(button, target) {
    const value = target.textContent;
    try {
      await navigator.clipboard.writeText(value);
      if (target.textContent !== value) return;
      reset(button);
      button.querySelector("use").setAttribute("href", "#check-icon");
      const done = t("Copiado", "Copied");
      if (button === copy) copy.querySelector("span").textContent = done;
      $("message").textContent = done;
      button.timer = setTimeout(() => reset(button), 1800);
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(target);
      $("message").textContent = t("Texto seleccionado. Usa la opción de copiar.", "Text selected. Use your device’s copy command.");
      $("message").classList.add("visible");
      setTimeout(() => $("message").classList.remove("visible"), 4000);
    }
  }

  function select(tab) {
    reset(copy);
    for (const button of tabs) {
      button.setAttribute("aria-selected", String(tab === button));
      button.tabIndex = tab === button ? 0 : -1;
    }
    const [value, hint, guide] = configs[tab.id];
    $("config").setAttribute("aria-labelledby", tab.id);
    // Keep CLI flags together when wrapping a command on narrow screens.
    $("value").replaceChildren(...value.split(/(--[a-z]+)/g).map(part => {
      if (!part.startsWith("--")) return part;
      const flag = document.createElement("span");
      flag.textContent = part;
      return flag;
    }));
    $("hint").textContent = hint;
    $("guide").hidden = !guide;
    if (guide) $("guide").href = guide;
    copy.setAttribute("aria-label", t("Copiar ", "Copy ") + tab.textContent.trim());
  }
  for (const tab of tabs) tab.onclick = () => select(tab);
  $("clients").onkeydown = (e) => {
    const i = tabs.indexOf(e.target);
    const move = { ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:tabs.length-1 };
    if (!Object.hasOwn(move, e.key)) return;
    e.preventDefault();
    const tab = tabs[(move[e.key] + tabs.length) % tabs.length];
    select(tab);
    tab.focus();
  };
  select(tabs[0]);
  copy.onclick = () => copyText(copy, $("value"));
  $("clients").hidden = copy.hidden = false;

  let current = 0;
  $("examples").querySelector("h2").textContent = t("Pruébalo en tu chat", "Try asking your agent");
  const question = prompt.querySelector("span");
  question.textContent = prompts[current];
  question.setAttribute("aria-live","polite");
  prompt.title = t("Copiar pregunta", "Copy prompt");
  prompt.onclick = () => copyText(prompt, question);
  $("next").title = t("Otra pregunta", "Another prompt");
  $("next").setAttribute("aria-label", $("next").title);
  $("next").onclick = () => {
    reset(prompt);
    current = (current + 1) % prompts.length;
    question.textContent = prompts[current];
  };
  $("examples").hidden = false;
}
