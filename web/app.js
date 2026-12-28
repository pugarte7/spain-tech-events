// The landing page never downloads the index. Only a shared community calls MCP.
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const en = document.documentElement.lang === "en" || query.get("lang") === "en";
const t = (es, english) => en ? english : es;
const home = t("/", "/en/");
const language = document.querySelector(".language");
const bit = $("bit");
const another = $("another");
const mobile = matchMedia("(max-width:640px)");
let lastTopic, miniature, resetBubble;

document.addEventListener("keydown", () => document.documentElement.removeAttribute("data-pointer"), true);
document.addEventListener("pointerdown", () => document.documentElement.setAttribute("data-pointer", ""), true);

// Older shared URLs use ?lang=en. The language switch links directly to the
// two static pages and carries the current community across.
if (en && document.documentElement.lang !== "en") {
  document.documentElement.lang = "en";
  for (const el of document.querySelectorAll("[data-en]")) {
    if (el.tagName === "META") el.content = el.dataset.en;
    else el.textContent = el.dataset.en;
  }
  language.setAttribute("aria-label", "Language");
  for (const link of document.querySelectorAll("[data-en-href]")) link.href = link.dataset.enHref;
  $("brand").href = home;
  $("examples").setAttribute("aria-label", "Sample conversation");
  $("agents").querySelector('[alt="Muse"]').title = "Muse from Meta";
}
for (const link of language.querySelectorAll("a")) {
  const alternate = new URL(link.href);
  if (query.has("community")) alternate.searchParams.set("community", query.get("community"));
  alternate.hash = location.hash;
  link.href = alternate;
  if (link.lang === document.documentElement.lang) link.setAttribute("aria-current", "true");
  else link.removeAttribute("aria-current");
}

if (/^[0-9a-f]{10}$/.test(query.get("event"))) {
  // Links shared before each event had its own page.
  location.replace(t("/evento/", "/en/event/") + query.get("event") + "/");
} else if (query.has("community")) {
  $("cover").hidden = true;
  $("faq").hidden = true;
  $("listing").hidden = false;
  $("home").href = home;
  $("result").textContent = t("Consultando el MCP…", "Checking the MCP server…");
  const { listing } = await import("./listing.js");
  await listing($("result"), query, t);
} else {
  setupCopy();
  setupExamples();
  animate();
  updateStars();
  describeQuestions();
}

function updateStars() {
  const count = document.querySelector("[data-stars]");
  const label = $("github").querySelector(".platform").textContent;
  const locale = t("es-ES", "en-GB");
  function show(n) {
    if (!Number.isSafeInteger(n) || n < 0) return;
    count.hidden = n < 10;
    count.textContent = count.hidden ? "" : n.toLocaleString(locale, { notation: "compact", maximumFractionDigits: 0 });
    const suffix = count.hidden ? "" : ", " + n.toLocaleString(locale) + t(" estrellas", " stars");
    $("github").setAttribute("aria-label", label + suffix);
  }
  show(Number(count.dataset.stars));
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

function setupCopy() {
  const copy = $("copy"), address = $("address"), message = $("message");
  const url = address.textContent;
  let attempt = 0, reset;
  address.classList.add("compact");
  copy.disabled = false;
  copy.onclick = async () => {
    const current = ++attempt;
    clearTimeout(reset);
    message.classList.add("sr");
    message.textContent = "";
    try {
      await navigator.clipboard.writeText(url);
      if (current !== attempt) return;
      address.classList.add("compact");
      copy.setAttribute("data-ok", "");
      window.posthog?.capture?.("link_copied");
      message.textContent = t("Enlace copiado. Pégalo en tu chat.", "Link copied. Paste it in your chat.");
      react();
    } catch {
      if (current !== attempt) return;
      copy.removeAttribute("data-ok");
      bit.classList.remove("happy");
      address.classList.remove("compact");
      window.getSelection()?.selectAllChildren(address);
      message.textContent = t("Enlace seleccionado. Usa la opción de copiar de tu dispositivo.", "Link selected. Use your device’s copy command.");
      message.classList.remove("sr");
    }
    reset = setTimeout(() => {
      address.classList.add("compact");
      copy.removeAttribute("data-ok");
      message.classList.add("sr");
      message.textContent = "";
    }, copy.hasAttribute("data-ok") ? 2000 : 5500);
  };
  address.parentElement.onclick = event => {
    if (!copy.contains(event.target) && window.getSelection()?.isCollapsed) copy.click();
  };
}

function react(topic) {
  function clear() {
    bit.classList.remove("happy");
    delete bit.dataset.reaction;
    miniature?.remove();
  }
  clearTimeout(resetBubble);
  clear();
  if (topic) {
    lastTopic = topic;
    bit.dataset.reaction = topic;
    // Keep the response visible if the person has scrolled past Bit.
    if (!mobile.matches && bit.getBoundingClientRect().top < 0) {
      if (!miniature) {
        miniature = document.createElement("span");
        miniature.className = "miniature";
        miniature.setAttribute("aria-hidden", "true");
        miniature.append(bit.querySelector("svg").cloneNode(true));
      }
      miniature.dataset.reaction = topic;
      another.append(miniature);
    }
  } else {
    bit.classList.add("happy");
  }
  resetBubble = setTimeout(clear, 1400);
}

// All examples start inert. Recheck on every request and on return from
// suspension, including pages restored from the browser's back/forward cache.
function setupExamples() {
  const topics = [...bit.querySelectorAll(".symbol")].map(icon => icon.dataset.topic);
  let entries = [...document.querySelectorAll(".exchange")];
  let active, timer;

  function updateBit() {
    bit.disabled = !mobile.matches && entries.length < 2;
    const label = mobile.matches ? t("Jugar con Bit", "Play with Bit") :
      t("Cambiar la pregunta de ejemplo", "Show another sample prompt");
    bit.setAttribute("aria-label", bit.disabled ? "Bit" : label);
  }

  function show(advance = false) {
    clearTimeout(timer);
    const now = Date.now();
    entries = entries.filter(entry => {
      if (Number(entry.dataset.until) > now) return true;
      entry.remove();
      return false;
    });
    $("examples").hidden = entries.length === 0;
    another.hidden = another.disabled = entries.length < 2;
    updateBit();
    if (!entries.length) return;
    const current = entries.indexOf(active);
    const next = entries[current < 0 ? 0 : (current + Number(advance)) % entries.length];
    if (next !== active) {
      if (active) active.inert = true;
      next.inert = false;
      active = next;
    }
    if (advance) react(active.dataset.topic);
    const until = Math.min(...entries.map(entry => Number(entry.dataset.until)));
    timer = setTimeout(show, Math.min(until - now, 86_400_000));
  }

  another.onclick = () => show(true);
  bit.onclick = () => {
    if (mobile.matches) react(topics[(topics.indexOf(lastTopic) + 1) % topics.length]);
    else another.click();
  };
  mobile.addEventListener("change", updateBit);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) show(); });
  window.addEventListener("pageshow", () => show());
  show();
}

// Build the FAQ metadata from the same openable questions in the active language.
function describeQuestions() {
  const mainEntity = [...$("faq").querySelectorAll("details")].map((item) => ({
    "@type": "Question", name: item.querySelector("summary").textContent,
    acceptedAnswer: { "@type": "Answer", text: item.querySelector("p").textContent.replace(/\s+/g," ").trim() },
  }));
  const schema = document.createElement("script");
  schema.type = "application/ld+json";
  schema.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity });
  document.head.append(schema);
}

function animate() {
  const setup = $("setup");
  const logos = $("agents").children;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const box = bit.getBoundingClientRect();
  let visible = box.bottom > 0 && box.top < innerHeight;
  let current = 0, rotation;
  function rotate() {
    const previous = logos[current];
    previous.removeAttribute("data-on");
    previous.setAttribute("data-out", "");
    setTimeout(() => previous.removeAttribute("data-out"), 340);
    current = (current + 1) % logos.length;
    logos[current].setAttribute("data-on", "");
  }
  function update() {
    const playing = visible && !document.hidden && !reduce.matches;
    if (playing === setup.classList.contains("moving")) return;
    setup.classList.toggle("moving", playing);
    if (playing) rotation = setInterval(rotate, 3500);
    else clearInterval(rotation);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(bit);
  reduce.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  update();
}
