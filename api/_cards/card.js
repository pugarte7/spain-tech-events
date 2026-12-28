// One event as a card of 358 by 640 px, and how its text is made to fit.

// CloudFront forwards query parameters but strips the browser's privacy headers.
const privacyQuery = () => navigator.doNotTrack === "1" || navigator.globalPrivacyControl ? "&dnt=1" : "";

function calendar(e) {
  const { days, hours, long, month: monthOnly } = dates(e), [first, last] = days;
  const across = last && first.slice(0, 7) !== last.slice(0, 7);
  const numbers = days.map((d) => Number(d.slice(8))).join("–");
  const month = across ? days.map((d) => onDay(d, { month: "short" })).join(" / ") : onDay(first, { month: last || !e.description ? "long" : "short" });
  const week = !e.description && !hours && !last ? first.slice(0, 4) : days.map((d) => onDay(d, { weekday: "short" })).join(t(" a ", " to "));
  const whole = days.map((d) => onDay(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })).join(t(" al ", " to "));
  const { city, full } = place(e), where = e.online && e.city ? t(`Online en ${city}`, `Online in ${city}`) : city || t("Lugar sin confirmar", "Place to be confirmed");
  const address = full || (e.region_name !== city ? e.region_name : "");
  const length = long && !last && hours && facts(e).length ? `, <span class="length">${esc(long)}</span>` : "";
  const sheet = monthOnly ? `<div class="sheet range" role="img" aria-label="${esc(monthOnly)}"><b>${esc(onDay(first, { year: "numeric" }))}</b><span>${esc(onDay(first, { month: "long" }))}</span></div>`
    : `<div class="sheet${last ? " range" : ""}" role="img" aria-label="${esc(whole)}"><b>${esc(month)}</b><span>${numbers}</span><small>${esc(week)}</small></div>`;
  return `<div class="date">
    ${sheet}
    <div class="where">
      ${monthOnly ? `<p class="hour"><strong>${upper(noDay())}</strong></p>` : ""}${hours ? `<p class="hour"><strong>${esc(hours)}</strong>${length}</p>` : ""}
      <p class="city">${text(where)}</p>
      ${address ? `<p class="address">${text(address)}</p>` : ""}
    </div>
  </div>`;
}

function columns(e) {
  const list = facts(e), { days, hours, long, month } = dates(e), topics = topicsOf(e);
  if (!list.length && long && hours && days.length === 1) list.push({ value: long, name: t("duración", "length") });
  if (!list.length && days.length > 1) {
    const n = Math.round((Date.parse(days[1]) - Date.parse(days[0])) / 864e5) + 1;
    list.push({ value: `${many(n)} ${t("días", "days")}`, name: t("duración", "length") });
  }
  if (!list.length && e.online === false && (hours || !topics.length)) list.push({ value: t("Presencial", "In person"), name: t("formato", "format") });
  if (list.length < 2 && topics.length) {
    const some = topics.slice(0, 2);
    list.push({ value: some.join(", "), name: some.length > 1 ? t("temas", "topics") : t("tema", "topic") });
  }
  if (!e.description && !hours && !month && days.length === 1) list.push({ value: upper(onDay(e.date, { weekday: "long" })), name: t("día", "day") });
  return list.length ? `<dl class="facts">${list.slice(0, 3).map((d) => `<div><dt>${text(d.name)}</dt><dd>${text(d.value)}</dd></div>`).join("")}</dl>` : "";
}

/** The page that takes proposals for talks, for a person who looks for events that do. */
const callOf = (e, proposing) => proposing && e.cfp_status === "open" && safe(e.cfp_url);

function cardHtml(e, proposing) {
  const type = typeOf(e), kind = named(TYPES, type), title = titleOf(e);
  const [color, drawing] = SCENES[type];
  const size = title.length > 95 ? 19 : title.length > 67 ? 20 : title.length > 40 ? 22 : 24;
  const talk = callOf(e, proposing), web = talk || (safe(e.register_url) ?? safe(e.url));
  const by = e.organizer && e.organizer !== title ? `${t("Organiza", "By")} ${e.organizer}` : web ? hostOf(web) : "";
  return `<article class="card ${type}${e.description ? "" : " brief"}" data-id="${e.id}" aria-label="${esc(title)}" style="--color:${color}; --title:${size}px">
    <header>
      <div class="kind"><h2><span class="sr">${esc(kind)}</span>${pixelWord(kind)}</h2>${scene(drawing)}</div>
      <h3>${text(title)}</h3>
      <div class="by"><p>${text(by)}</p>${web ? `<a class="web" data-step="page" ${link(web)}>${talk ? t("Proponer", "Submit") : "Web"} ${art("link")}</a>` : ""}</div>
    </header>
    <div class="body">
      ${calendar(e)}
      ${e.description ? `<div class="about"><p class="lines"></p>${creditOf(e)}</div>` : creditOf(e)}
      ${columns(e)}
      <div class="choices">
        <button class="pass" type="button" aria-label="${t("Paso", "Pass")}" title="${t("Paso", "Pass")}">${key("pass")}</button>
        <button class="keep" type="button" aria-label="${t("Me interesa", "Interested")}" title="${t("Me interesa", "Interested")}">${key("keep")}</button>
      </div>
    </div>
  </article>`;
}

// The same event in the saved list.
function savedItem(e, site, proposing) {
  const name = titleOf(e), where = e.online ? "Online" : place(e).city, know = warning(e);
  const date = text([where, when(e)].filter(Boolean).join(" · "))
    .replace(/(?:(?:desde las|from) )?\d\d:\d\d(?: (?:a|to) \d\d:\d\d)?/, '<span class="clock">$&</span>');
  const signup = safe(e.register_url), talk = callOf(e, proposing), web = signup ?? safe(e.url), calendar = `${site}/api/events?calendario=${e.id}${privacyQuery()}`;
  const action = (label, url, step) => `<a class="button"${step ? ` data-step="${step}"` : ""} ${link(url)} aria-label="${label}, ${esc(name)}">${label}</a>`;
  return `<li data-id="${e.id}">
    <h3>${text(name)}</h3>
    <p class="when">${date}</p>
    ${know ? `<p class="warning">${esc(know)}</p>` : ""}${creditOf(e)}
    <div class="links">
      ${talk ? action(t("Proponer una charla", "Submit a talk"), talk) : ""}${web ? action(t("Abrir la web", "Open page"), web, signup ? "signup" : "page") : ""}
      ${dates(e).month ? "" : action(t("Al calendario", "Add to calendar"), calendar)}
    </div>
  </li>`;
}

// The credit has its room before the text is cut. The type shrinks in two steps to leave three lines
// of text, and only then the card grows. Needs the fonts loaded and the card in the page.
function fit(el, e) {
  const body = el.querySelector(".body"), p = body.querySelector(".lines"), title = el.querySelector("h3");
  const words = plain(e.description).split(" "), blocks = [...body.children];
  const high = (node) => node.getBoundingClientRect().height;
  const room = () => high(body) - parseFloat(getComputedStyle(body).paddingBottom) - blocks.reduce((sum, block) => sum + high(block), 0);
  el.style.removeProperty("height");
  el.style.setProperty("--tight", 0);
  title.style.removeProperty("font-size");
  if (title.scrollWidth > title.clientWidth) { // one word wider than the card
    const size = parseFloat(getComputedStyle(title).fontSize);
    title.style.fontSize = Math.max(16, Math.floor(size * title.clientWidth / title.scrollWidth)) + "px";
  }
  // Words kept together, unless the line is narrower than they are.
  for (const joined of el.querySelectorAll(".joined")) if (joined.offsetWidth > joined.parentElement.clientWidth) joined.classList.remove("joined");
  if (p) p.textContent = "";
  let gaps, line;
  for (const tight of [0, .5, 1]) {
    el.style.setProperty("--tight", tight);
    gaps = (16 - tight * 6) * blocks.length;
    line = p ? parseFloat(getComputedStyle(p).lineHeight) : 0;
    if (room() >= gaps + 3 * line) break;
  }
  const missing = gaps + 3 * line - room();
  if (missing > 0) el.style.height = el.offsetHeight + Math.ceil(missing) + "px";
  if (!p) return;

  p.innerHTML = text(e.description);
  if (room() >= gaps) return;
  const cut = (n) => {
    p.innerHTML = `${text(words.slice(0, n).join(" ").replace(/[\s,.;:(·|–-]+$/, ""))}… <button class="more" type="button" aria-expanded="false">${t("Leer más", "Read more")}</button>`;
  };
  let low = 0, top = words.length - 1;
  while (low < top) {
    const n = Math.ceil((low + top) / 2);
    cut(n);
    if (room() >= gaps) low = n;
    else top = n - 1;
  }
  // Not «de…» or «las…» at the end, when the line stays without them.
  let n = low;
  cut(n);
  const lines = high(p);
  while (n > 1 && /^(?:a|al|con|de|del|e|el|en|la|las|los|o|para|por|que|un|una|y|an|and|at|for|in|of|on|or|the|to|with)$/i.test(words[n - 1])) n--;
  if (n !== low) {
    cut(n);
    if (high(p) < lines) cut(low);
  }
}

function openText(el, e) {
  const body = el.querySelector(".body");
  body.hidden = true;
  body.querySelector(".more").setAttribute("aria-expanded", "true");
  body.insertAdjacentHTML("afterend", `<section class="reading" aria-label="${t("Descripción completa", "Full description")}">
    <p class="whole" tabindex="0">${text(e.description)}</p>${creditOf(e)}
    <button class="back" type="button">${art("undo")} ${t("Volver a la ficha", "Back to the card")}</button>
  </section>`);
  el.querySelector(".whole").focus({ preventScroll: true });
}
function closeText(el) {
  const reading = el?.querySelector(".reading");
  if (!reading) return false;
  reading.remove();
  el.querySelector(".body").hidden = false;
  const more = el.querySelector(".more");
  more.setAttribute("aria-expanded", "false");
  more.focus({ preventScroll: true });
  return true;
}
