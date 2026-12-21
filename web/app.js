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
updateStars();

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

function updateStars() {
  const count = document.querySelector("[data-stars]");
  const label = t("Danos una estrella en GitHub", "Star us on GitHub");
  function show(n) {
    if (!Number.isSafeInteger(n) || n < 0) return;
    count.textContent = n.toLocaleString(t("es-ES", "en-US"));
    count.hidden = false;
    const unit = n === 1 ? t("estrella", "star") : t("estrellas", "stars");
    $("github").setAttribute("aria-label", label + ", " + count.textContent + " " + unit);
  }
  $("github").setAttribute("aria-label", label);
  if (!count.hidden) show(Number(count.textContent));
  async function refresh() {
    if (document.hidden) return;
    try {
      const response = await fetch("/api/stars", { signal: AbortSignal.timeout(6000) });
      if (response.ok) show((await response.json()).stars);
    } catch { /* Keep the last known count when offline. */ }
  }
  refresh();
  setInterval(refresh, 60_000);
}

function setup() {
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
    $("clients").querySelector('[alt="Muse"]').title = "Muse from Meta";
    $("clients").setAttribute("aria-label", "MCP agents");
    $("hint").textContent = "Paste the link into your agent’s chat or add it as an MCP server.";
  }
  const celebrate = animate();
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

  reset(copy);
  copy.setAttribute("aria-label", t("Copiar enlace MCP", "Copy MCP link"));
  copy.onclick = () => copyText(copy, $("value"));
  copy.hidden = false;
  $("value").parentElement.onclick = (event) => {
    if (!copy.contains(event.target) && window.getSelection().isCollapsed) copy.click();
  };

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

// The same seven logos stay visible below the link and rotate in the subtitle.
function animate() {
  const bit = $("bit"), toggle = $("motion");
  const logos = [...$("clients").children].map((image) => {
    const frame = document.createElement("span");
    frame.append(image.cloneNode());
    $("agents").append(frame);
    return frame;
  });
  logos[0].setAttribute("data-on", "");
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
