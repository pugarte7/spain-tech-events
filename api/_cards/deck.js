// The deck: which event is on top, what was chosen, the gesture and the list of the end.
const $ = (selector, from = document) => from.querySelector(selector);
const root = document.documentElement, deck = $("#deck"), list = $("#list"), notice = $("#notice"), near = $("#near");
const undoButton = $("#undo"), savedButton = $("#saved");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const ID = /^[0-9a-f]{10}$/;

// `events` is what the search found so far. `yes` and `no` hold ids, and `moves` is the way back.
let events = [], known = new Map(), yes = new Set(), no = new Set(), moves = [];
let result = null, asked = {}, context = {}, listing = false, handed = "", busy = false, started = false;
// What surrounds the cards. A chat sets its own in chat.js, a tool that draws them in drawn.js, and the web page in web/cards.js.
let host = {
  open: null,         // (url) => Promise, or null when links work by themselves
  site: "",           // same origin on the web, absolute in a chat
  at: null,           // (place, instead) => the address of the same search there, or of the place alone
  more: null,         // () => Promise<tool result>
  message: null,      // (ids) => what the person asks their agent
  hand: null,         // (text) => Promise<"sent" | "written" | "both" | "copied">
  rest: null,         // { url, total }, when the search has more events than can come here
  save() {},
  count() {},         // (step, about the event): what is counted, never who
};
const tally = (step, e, named) => host.count(step, { event_type: typeOf(e), ...(named && { event_id: e.id }) });
/** For an agent that has only the link: the address says how to sign up for them. */
const signupWords = (site, ids) => {
  const address = `${site}/api/events?apuntar=${ids.join(",")}`;
  return t(`Apúntame a ${ids.length === 1 ? "este evento" : "estos eventos"}: ${address}\nRellena cada inscripción, enséñamela y envíala solo cuando te diga que sí.`,
    `Sign me up for ${ids.length === 1 ? "this event" : "these events"}: ${address}\nFill in each sign-up, show it to me and send it only when I say yes.`);
};
const chosen = () => [...yes].map((id) => known.get(id)).filter(Boolean);
const remaining = () => events.filter((e) => !yes.has(e.id) && !no.has(e.id));

/** A tool result becomes the deck. `add` keeps what was there, for the next page of a search. */
function present(answer, add = false) {
  const out = answer?.isError ? null : answer?.structuredContent, extra = answer?._meta?.["spaintechevents.com/cards"] ?? {};
  const closest = !out?.events?.length && out?.no_match?.suggestions;
  const found = (closest || out?.events || []).filter((e) => ID.test(e.id)).map((e) => ({
    ...extra[e.id], ...e, register_url: e.register_url ?? extra[e.id]?.register_url,
  }));
  if (!add) { stop(); clear(); events = []; no.clear(); moves = []; listing = false; handed = ""; coming = null; }
  for (const e of found) if (!events.some((x) => x.id === e.id)) { events.push(e); known.set(e.id, e); }
  result = out ? { ...out, near: Boolean(closest) } : { failed: true, ...answer?.structuredContent };
  if (!add) for (const id of yes) if (!known.has(id)) yes.delete(id);
  if (!add) render();
}

// The next page of the search comes before the last cards are gone.
let coming = null, late = false;
function ahead(left) {
  if (left > 4 || coming || !result?.next_offset || !host.more) return;
  const mine = coming = host.more().then((page) => {
    if (coming !== mine) return; // another search has started
    if (page?.isError || !page?.structuredContent) throw new Error("no page");
    present(page, true);
  }).catch(() => { if (coming === mine) result.next_offset = undefined; })
    .finally(() => { if (coming === mine) { coming = null; late = Boolean(gesture); if (!gesture && !listing) render(); } });
}

// --- The cards in the page --------------------------------------------------------------

const cards = new Map();
function cardOf(e) {
  if (!cards.has(e.id)) {
    deck.insertAdjacentHTML("beforeend", cardHtml(e, asked.cfp === "open"));
    const el = deck.lastElementChild;
    el.inert = true;
    cards.set(e.id, el);
    fit(el, e);
  }
  return cards.get(e.id);
}
function clear() { cards.clear(); deck.replaceChildren(); }
const onTop = () => (listing ? null : cards.get(remaining()[0]?.id));

// One more card than the two in sight is ready, so that a fast hand never waits for it.
let preparing;
function prepare(left) {
  clearTimeout(preparing);
  preparing = setTimeout(() => {
    if (left[2]) cardOf(left[2]);
    const wanted = new Set([...left.slice(0, 3).map((e) => e.id), moves.at(-1)?.id]);
    for (const [id, el] of cards) if (!wanted.has(id) && !el.classList.contains("leaving")) { cards.delete(id); el.remove(); }
  }, 240);
}

function render(focus = "") {
  late = false;
  es = !(context.locale || "es").toLowerCase().startsWith("en");
  root.lang = t("es", "en");
  root.classList.toggle("dark", context.theme === "dark");
  $("h1").textContent = title();
  if (!started) return;
  const left = remaining(), ended = Boolean(result) && !left.length && !coming, covered = listing || !left.length;
  near.textContent = covered || !result ? "" : above();
  near.hidden = !near.textContent;
  undoButton.innerHTML = art("undo") + t("Deshacer", "Undo");
  undoButton.disabled = !moves.length;
  savedButton.innerHTML = `${art("heart")}${t("Guardados", "Saved")} (${yes.size})`;
  savedButton.setAttribute("aria-expanded", String(covered));
  savedButton.hidden = covered;
  $(".controls").hidden = !events.length;
  // On a short screen the person had to scroll down to reach Saved. Start the new view at its top.
  if (list.hidden === covered && window.scrollY) window.scrollTo(0, 0);
  list.hidden = !covered;
  deck.classList.toggle("covered", covered);
  const [e, next] = covered ? [] : left;
  if (e) { cardOf(e); if (next) cardOf(next); }
  for (const [id, el] of cards) {
    el.inert = id !== e?.id;
    el.classList.toggle("top", id === e?.id);
    el.classList.toggle("next", id === next?.id);
  }
  deck.style.height = e ? cards.get(e.id).offsetHeight + "px" : "";
  if (covered) {
    list.innerHTML = !result || (!left.length && coming) ? `<p class="empty">${t("Buscando eventos…", "Finding events…")}</p>` : events.length ? savedHtml(ended) : nothing();
    raiseButtons();
    if (events.length && result) $("h2", list)?.focus({ preventScroll: true });
  } else {
    list.replaceChildren();
    if (focus) cards.get(e.id).querySelector(focus)?.focus({ preventScroll: true });
    prepare(left);
  }
  ahead(left.length);
}

const taken = (field) => result?.understood?.filter((u) => u.field === field) ?? [];
/** Those that may be free, or not: they do not say. */
const quiet = (n = result?.price_not_published) => (!n ? "" : n === 1 ? t("Hay 1 más que no publica su precio.", "1 more does not publish its price.")
  : t(`Hay ${n} más que no publican su precio.`, `${n} more do not publish their price.`));
/** What is said over the cards: that nothing met the search, or what it was taken for and what it leaves out. */
function above() {
  const { near, no_match: none, understood = [], unread_dates: unread = [] } = result;
  const lost = unread.length ? t(`No entiendo la fecha «${unread.join(", ")}», así que busco sin ella. Prueba con 27/12/2026, hoy o mañana.`, `I can't read the date “${unread.join(", ")}”, so I searched without it. Try 27/12/2026, today or tomorrow.`) : "";
  if (lost) return lost;
  if (near) return none.nearest_first ? t(`No hay ninguno en ${none.place}. Estos son los más cercanos.`, `None in ${none.place}. These are the nearest.`)
    : t("Ninguno cumple todo lo que buscas. Estos son los más parecidos.", "None matches everything you asked for. These are the closest.");
  const read = [...new Set(understood.map((u) => u.query ?? u.place))].join(", ");
  return [read && t(`Resultados de ${read}${quiet() && "."}`, `Results for ${read}${quiet() && "."}`), quiet()].filter(Boolean).join(" ");
}

/** What the search was, for whoever hears the page instead of seeing it. */
function title() {
  const [read] = ["city", "province", "region"].flatMap(taken), query = taken("query")[0]?.query ?? asked.query;
  const where = read?.place || asked.city || asked.province || asked.region, online = /^(true|1|yes|si|sí)$/i.test(asked.online ?? "");
  return t("Eventos", "Events") + (query ? t(" de ", " about ") + query : "") + (online ? " online" : where ? t(" en ", " in ") + upper(String(where)) : t(" en España", " in Spain"));
}
// "Lorca" written as the subject: another town takes its place there.
const placeAsSubject = () => !(asked.city || asked.province || asked.region);
function nothing() {
  const { failed, reason, places = [], no_match: none } = result;
  const say = (title, text, names = []) => `<h2 tabindex="-1">${esc(title)}</h2><div class="empty">${text && `<p>${esc(text)}</p>`}${names.length ? placesHtml(names) : ""}</div>`;
  const other = t("Prueba con otra ciudad.", "Try another city.");
  if (reason === "ambiguous") return say(t("¿Cuál de estos?", "Which one?"), "", places);
  if (reason === "unknown") return say(t("No encuentro ese sitio", "I can't find that place"), places.length ? t("¿Buscas alguno de estos?", "Did you mean one of these?") : other, places);
  if (reason === "abroad") return say(t("Solo hay eventos en España", "Only events in Spain"), other);
  if (reason === "dates") return say(t("No hay días entre esas fechas", "No days between those dates"), t("La última ya ha pasado o es anterior a la primera.", "The last one has passed or comes before the first."));
  if (failed) return say(t("No se han podido cargar los eventos", "The events could not be loaded"), t("Inténtalo otra vez en un momento.", "Try again in a moment."));
  const alone = none?.place && Object.keys(none.without).every((key) => ["city", "province", "region", "radius_km", ...(placeAsSubject() ? ["query"] : [])].includes(key));
  return say(alone ? t(`No hay eventos en ${none.place}`, `No events in ${none.place}`) : t("No hay eventos con esa búsqueda", "No events match that search"),
    ...(none?.nearest ? [t("Los más cercanos:", "The nearest:"), none.nearest.map((town) => town.city)] : [quiet() || t("Prueba con otro tema u otra ciudad.", "Try another subject or city.")]));
}
const placesHtml = (names) => (host.at
  ? `<div class="places">${names.map((name) => `<a class="button" href="${esc(host.at(name, placeAsSubject()))}">${esc(name)}</a>`).join("")}</div>`
  : `<p>${esc(names.join(", "))}</p>`);

function savedHtml(ended) {
  const saved = chosen(), items = saved.map((e) => savedItem(e, host.site, asked.cfp === "open")).join("");
  const none = `<p class="empty">${art("heart")}${ended ? t("No has guardado ningún evento.", "You have not saved any event.") : t("Los eventos que marques con el corazón aparecerán aquí.", "The events you mark with the heart will appear here.")}</p>`;
  return `<h2 tabindex="-1">${t("Guardados", "Saved")} (${saved.length})</h2>
    ${items ? `<ol>${items}</ol>` : none}
    <div class="actions">${actionsHtml(saved, ended)}</div>`;
}
const actionsHtml = (saved, ended) => `${saved.length ? handHtml(saved) : ""}
  ${ended && host.rest ? `<a class="button" ${link(host.rest.url)}>${t(`Ver los ${host.rest.total} en la web`, `See all ${host.rest.total} on the web`)}</a>` : ""}
  <button class="button" type="button" data-do="${ended ? "again" : "deck"}">${ended ? t("Empezar de nuevo", "Start again") : t("Seguir viendo eventos", "Keep looking")}</button>`;

/** The way to the agent: a message in the chat or, where the view cannot write one, a text to paste. */
function handHtml(saved) {
  const done = (words) => `<p class="done" tabindex="-1">${words}</p>`;
  if (handed === "sent") return done(t("Tu agente ya tiene la lista. Sigue en el chat.", "Your agent has the list. Carry on in the chat."));
  if (handed === "written") return done(t("El mensaje está en el chat. Envíalo y tu agente sigue.", "The message is in the chat. Send it and your agent carries on."));
  if (handed === "both") return done(t("El mensaje está en el chat. Envíalo y tu agente sigue. Si no lo ves, pégalo: también está copiado.",
    "The message is in the chat. Send it and your agent carries on. If you do not see it, paste it: it is copied too."));
  if (handed === "copied") return done(t("Mensaje copiado. Pégalo en el chat con tu agente y envíalo: él rellena cada inscripción y te la enseña antes de enviarla.",
    "Message copied. Paste it into the chat with your agent and send it: it fills in each sign-up and shows it to you before sending."));
  if (handed === "manual") return done(t("Copia este texto y pégalo en el chat con tu agente.", "Copy this text and paste it into the chat with your agent.")) +
    `<textarea readonly rows="6" aria-label="${t("Mensaje para tu agente", "Message for your agent")}">${esc(host.message(saved.map((e) => e.id)))}</textarea>`;
  const label = saved.length === 1 ? t("Apúntame a este", "Sign me up for this one") : t(`Apúntame a estos ${saved.length}`, `Sign me up for these ${saved.length}`);
  return `<button class="button main" type="button" data-do="hand">${label}</button>`;
}

// --- Choosing --------------------------------------------------------------------------------

const moved = (dx) => `translate3d(${dx}px,0,0)`;
function settle(el) {
  el.getAnimations().forEach((a) => a.cancel());
  el.classList.remove("leaving", "drag");
  el.style.removeProperty("transform");
}
function settleCards() {
  for (const el of cards.values()) if (el !== gesture?.el) settle(el);
}
function choose(kept, dx = 0, focus = "", keyboard = false) {
  const el = onTop(), [e] = remaining();
  if (!el || el.querySelector(".reading")) return;
  const calm = reduced.matches || keyboard;
  if (calm) settleCards(); // a previous swipe may still be leaving
  else settle(el);
  const at = Date.now(), previous = moves.at(-1);
  const streak = previous && at - previous.at < 6000 ? previous.streak + 1 : 1;
  moves.push({ id: e.id, kept, at, streak });
  (kept ? yes : no).add(e.id);
  handed = "";
  host.save();
  tally(kept ? "saved" : "passed", e);
  if (!calm) {
    el.classList.add("leaving");
    el.animate([{ transform: moved(dx), opacity: 1 }, { transform: moved((kept ? 1 : -1) * (el.offsetWidth + 32)), opacity: 0 }],
      { duration: 185, easing: "cubic-bezier(.32,.72,0,1)" }).onfinish = () => el.classList.remove("leaving");
  }
  render(focus); // the next card takes the finger from this moment
  combo.play(streak, { kept, calm });
  const [now] = remaining();
  notice.textContent = `${kept ? t("Guardado", "Saved") : t("Descartado", "Passed")}. ${now ? titleOf(now) : t("Fin de los eventos.", "No more events.")}`;
}
/** Whatever was moving or open goes back to its place. */
function stop() {
  gesture = null;
  combo.stop();
  settleCards();
  for (const el of cards.values()) closeText(el);
}
function undo() {
  const move = moves.pop();
  if (!move) return;
  stop();
  (move.kept ? yes : no).delete(move.id);
  listing = false;
  handed = "";
  host.save();
  render();
  notice.textContent = titleOf(known.get(move.id));
}
function toggleList() {
  if (!remaining().length) return;
  stop();
  listing = !listing;
  render();
}
function again() {
  stop();
  for (const e of events) { yes.delete(e.id); no.delete(e.id); }
  moves = [];
  handed = "";
  host.save();
  render();
}
async function hand() {
  if (busy) return;
  const saved = chosen(), was = [...yes].join(), button = $('[data-do="hand"]', list);
  busy = button.disabled = true;
  const how = await host.hand(host.message(saved.map((e) => e.id))).catch(() => "manual");
  busy = button.disabled = false;
  if (how !== "manual") for (const e of saved) tally("asked", e, true);
  if (was !== [...yes].join()) return; // the list changed while the chat answered
  handed = how;
  const actions = $(".actions", list); // and not the whole list, which would lose its place
  if (!actions) return;
  actions.innerHTML = actionsHtml(saved, !remaining().length);
  $(".done", actions).focus({ preventScroll: true });
  notice.textContent = $(".done", actions).textContent;
}

// --- The gesture --------------------------------------------------------------------------------

// The card is the finger: 1:1, with no easing. Past a quarter of its width, or flicked, it goes.
// Touch events and not pointer events: inside a chat's frame on iOS the last touchend can come
// with no points, so the finger is known by its identifier and the last move counts.
const FAR = .25, FLICK = .48, CUT = 12; // of the width, px/ms, px
let gesture = null, noClickUntil = 0;
function grab(event, point, id) {
  const el = onTop();
  if (gesture || !el || !event.target.closest(".top") || event.target.closest("a, .choices, .reading")) return;
  noClickUntil = 0;
  const from = el.getBoundingClientRect().left - deck.getBoundingClientRect().left; // caught on its way back
  settle(el);
  el.style.transform = moved(from);
  gesture = { el, id, sideways: false, from, x: point.clientX, y: point.clientY, dx: from, dy: 0, track: [{ x: point.clientX, t: event.timeStamp }] };
}
function drag(event, point) {
  const g = gesture;
  if (!g) return;
  const dx = point.clientX - g.x, across = Math.abs(dx);
  g.dy = Math.abs(point.clientY - g.y);
  if (!g.sideways) {
    if (Math.max(across, g.dy) < 6) {
      // iOS listens best to the first moves: a clear one keeps the page from scrolling.
      if (across >= 4 && across > 1.5 * g.dy && event.cancelable) event.preventDefault();
      return;
    }
    if (g.dy >= across) return release(event, "back"); // the page scrolls
    g.sideways = true;
    g.el.classList.add("drag");
    if (event.type === "pointermove") deck.setPointerCapture(g.id);
  }
  if (event.cancelable) event.preventDefault();
  g.dx = g.from + dx;
  g.el.style.transform = moved(g.dx);
  g.track.push({ x: point.clientX, t: event.timeStamp });
  while (g.track.length > 2 && event.timeStamp - g.track[0].t > 95) g.track.shift();
}
/** `how`: "up", the finger let go; "cut", the app around the page took the touch; "back", neither. */
function release(event, how = "up") {
  const g = gesture;
  if (!g) return;
  gesture = null;
  if (g.sideways) noClickUntil = performance.now() + 320;
  const first = g.track[0], last = g.track.at(-1), far = Math.abs(g.dx), side = Math.sign(g.dx);
  const speed = side * (last.x - first.x) / Math.max(12, event.timeStamp - first.t);
  const goes = how === "up" ? far >= g.el.offsetWidth * FAR || (far >= 18 && speed > FLICK && event.timeStamp - last.t < 90)
    // Nobody let go and no more of this touch will come: a clear sideways move was a swipe.
    : how === "cut" && far >= CUT && far > 1.2 * g.dy && speed >= 0;
  settle(g.el);
  if (g.sideways && goes) return choose(g.dx > 0, g.dx);
  if (far && !reduced.matches) g.el.animate([{ transform: moved(g.dx) }, { transform: moved(0) }], { duration: 235, easing: "cubic-bezier(.22,1.32,.42,1)" });
  if (late) render(); // more events came while the finger was down
}

const touch = (points) => [...points].find((point) => point.identifier === gesture?.id);
deck.addEventListener("touchstart", (event) => {
  if (event.touches.length !== 1) return release(event, "back");
  grab(event, event.touches[0], event.touches[0].identifier);
}, { passive: true });
deck.addEventListener("touchmove", (event) => { const point = touch(event.touches); if (point) drag(event, point); }, { passive: false });
deck.addEventListener("touchend", (event) => { if (gesture && !touch(event.touches)) release(event); });
deck.addEventListener("touchcancel", (event) => release(event, "cut"));
const mouse = (event) => event.pointerType !== "touch" && event.pointerId === gesture?.id;
deck.addEventListener("pointerdown", (event) => { if (event.pointerType !== "touch" && event.button === 0) grab(event, event, event.pointerId); });
addEventListener("pointermove", (event) => { if (mouse(event)) drag(event, event); });
addEventListener("pointerup", (event) => { if (mouse(event)) release(event); });
addEventListener("pointercancel", (event) => { if (mouse(event)) release(event, "back"); });

deck.addEventListener("click", (event) => {
  const el = onTop();
  if (!el) return;
  if (event.target.closest(".more")) { if (performance.now() > noClickUntil) openText(el, remaining()[0]); }
  else if (event.target.closest(".back")) closeText(el);
  else if (event.target.closest(".choices button")) {
    const kept = Boolean(event.target.closest(".keep")), keyboard = !event.detail;
    choose(kept, 0, keyboard ? (kept ? ".keep" : ".pass") : "", keyboard);
  }
});
document.addEventListener("click", (event) => {
  const anchor = event.target.closest("a[href]");
  const step = anchor?.dataset.step, about = known.get(anchor?.closest("[data-id]")?.dataset.id);
  if (step && about) tally(step, about, true);
  if (!anchor || !host.open) return;
  event.preventDefault();
  host.open(anchor.href).catch(() => { notice.textContent = t("El chat no ha podido abrir el enlace.", "The chat could not open the link."); });
});
undoButton.addEventListener("click", undo);
savedButton.addEventListener("click", toggleList);
list.addEventListener("click", (event) => ({ deck: toggleList, again, hand })[event.target.closest("[data-do]")?.dataset.do]?.());
addEventListener("keydown", (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.repeat || gesture || event.target.closest?.("input, textarea")) return;
  if (event.key === "Escape") { if (listing) toggleList(); else closeText(onTop()); }
  if (!listing && ["ArrowRight", "ArrowLeft"].includes(event.key)) {
    event.preventDefault();
    choose(event.key === "ArrowRight", 0, "", true);
  }
});

// --- Size ------------------------------------------------------------------------------------------

let wide = 0, high = 640, room = 0;
function refit() {
  stop();
  for (const [id, el] of cards) fit(el, known.get(id));
  render();
}
/** A saved list that has grown past a card would leave its buttons far below, so they go first. */
function raiseButtons() {
  if (room > high && $("ol", list) && list.offsetHeight > high) $("h2", list).after($(".actions", list));
}
/** The room a chat gives, if it says so. Under 520 px the card would lose its text, so the frame scrolls.
 * On a phone, dragging up or down inside the view scrolls the conversation, and the end of a list that scrolls by itself
 * could not be reached: the saved list takes all the room there is before it does.
 * https://claude.com/docs/connectors/building/mcp-apps/design-guidelines#scrolling-and-gestures */
function setHigh(most) {
  room = most > 0 ? Math.max(520, most - 24 - 52) : Infinity;
  root.style.setProperty("--room", room < Infinity ? room + "px" : "none");
  const next = Math.min(640, room);
  if (next === high) return;
  high = next;
  root.style.setProperty("--high", high + "px");
  if (started) refit();
}
addEventListener("resize", () => {
  if (!started || wide === deck.offsetWidth) return;
  wide = deck.offsetWidth;
  refit();
});
reduced.addEventListener("change", () => {
  combo.stop();
  if (reduced.matches) settleCards();
});
// The text is measured, so it waits for its fonts.
Promise.allSettled(['400 24px Fraunces', '400 16px "DM Sans"', '700 16px "DM Sans"'].map((font) => document.fonts.load(font))).then(() => {
  started = true;
  wide = deck.offsetWidth;
  render();
});
