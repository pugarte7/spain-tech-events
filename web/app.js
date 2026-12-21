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
$("brand").href = t("/", "/?lang=en");
$("star-label").textContent = t("Danos una estrella en ", "Star us on ");
$("github").setAttribute("aria-label", t("Danos una estrella en GitHub", "Star us on GitHub"));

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
  const celebrate = animate();
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  const publicEndpoint = $("value").textContent;
  const endpoint = local ? location.origin + "/mcp" : publicEndpoint;
  const serverName = local ? "spain-tech-events-local" : "spain-tech-events";
  const terminal = t("Ejecuta este comando en la terminal.", "Run this command in your terminal.");
  const configs = {
    url: [endpoint, t("Pega esta URL en la configuración MCP de tu agente.", "Paste this URL into your agent’s MCP settings.")],
    codex: [`codex mcp add ${serverName} --url ${endpoint}`, terminal, "https://developers.openai.com/codex/mcp/"],
    claude: [`claude mcp add --transport http ${serverName} ${endpoint}`, terminal, "https://code.claude.com/docs/en/mcp"],
    cursor: [JSON.stringify({ mcpServers: { [serverName]: { url: endpoint } } }, null, 2),
      t("Añade el servidor a ~/.cursor/mcp.json.", "Add the server to ~/.cursor/mcp.json."), "https://cursor.com/docs/context/mcp"],
    // Muse runs in the cloud. A local preview URL would point to its own host.
    muse: [t("Crea un conector personalizado llamado Spain Tech Events para este MCP remoto. Usa Streamable HTTP sin autenticación.",
      "Create a custom connector named Spain Tech Events for this remote MCP server. Use Streamable HTTP without authentication.") +
      "\n" + publicEndpoint,
      t("Pégalo en el chat de Muse si tu cuenta admite conectores MCP.",
        "Paste in Muse chat if your account supports MCP connectors."),
      "https://www.meta.com/" + t("es-es/","") + "help/superintelligence/1687253048996149/"],
  };
  const prompts = t([
    "Busca tres hackathons en España y dime cómo inscribirme.",
    "Encuentra comunidades de IA en Valencia y dime cuándo se reúnen.",
    "¿Qué conferencias en España aún aceptan ponencias?",
    "Busca los próximos TEDx en Barcelona y comprueba si quedan plazas.",
    "¿Qué eventos de tecnología hay a menos de 20 km de Bilbao?",
  ], [
    "Find three hackathons in Spain and tell me how to sign up.",
    "Find AI communities in Valencia and tell me when they meet.",
    "Which conferences in Spain are still accepting talk proposals?",
    "Find upcoming TEDx events in Barcelona and check availability.",
    "What tech events are within 20 km of Bilbao?",
  ]);

  if (en) {
    $("action").textContent = "Find";
    $("subject").textContent = "tech events";
    $("in").textContent = "in";
    $("spain").textContent = "Spain";
    $("intro").textContent = "Connect your agent";
    $("suffix").textContent = "to the MCP server.";
    $("free").textContent = "Free, no sign-up.";
    $("agents").querySelector('[alt="Muse"]').title = "Muse from Meta";
  }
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
      celebrate();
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
  $("bit").setAttribute("aria-label", t("Cambiar la pregunta de ejemplo", "Show another sample prompt"));
  $("bit").disabled = false;
  $("bit").onclick = () => { $("next").click(); celebrate(); };
}

// Keep the decorative logo independent of the selected setup instructions.
function animate() {
  const bit = $("bit"), toggle = $("motion"), logos = [...$("agents").children];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = reduce.matches, current = 0, rotation, resetBubble;
  function rotate() {
    const previous = logos[current];
    previous.removeAttribute("data-on");
    previous.setAttribute("data-out", "");
    setTimeout(() => previous.removeAttribute("data-out"), 340);
    current = (current + 1) % logos.length;
    logos[current].setAttribute("data-on", "");
  }
  function update() {
    clearInterval(rotation);
    const playing = !paused && !document.hidden;
    $("setup").classList.toggle("moving", playing);
    if (playing) rotation = setInterval(rotate, 3500);
    toggle.querySelector("span").textContent = paused ? t("Activar animaciones", "Play animations") :
      t("Pausar animaciones", "Pause animations");
    toggle.querySelector("path").setAttribute("d", paused ? "M6 4l13 8-13 8z" : "M8 5v14m8-14v14");
  }
  toggle.hidden = false;
  toggle.onclick = () => { paused = !paused; update(); };
  reduce.addEventListener("change", () => { paused = reduce.matches; update(); });
  document.addEventListener("visibilitychange",update);
  update();
  return () => {
    clearTimeout(resetBubble);
    bit.classList.add("happy");
    resetBubble = setTimeout(() => bit.classList.remove("happy"), 1400);
  };
}
