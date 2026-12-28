// The view of the chats (api/_events_app.html) as a page.
//   /tarjetas/?q=ia&lugar=madrid   a search, with the same words as /api/events
//   /tarjetas/?ciudad=Madrid&agenda=1   every date on that agenda, in order
//   /tarjetas/#<ids>               the events a chat found, five bytes for each id
// Any of them with idioma=en is in English: the address says it, since a computer may be in another language than its person.
// It runs after the view's own script and gives it what a chat would.
{
  const form = document.createElement("form");
  const NAMES = ["q", "lugar", "ciudad", "tipo", "tema", "gratis", "desde", "hasta", "cfp"];
  let search = {}, asking = null, selection;

  const key = "ste-cards";
  function save() {
    // A phone may reload the page after opening a sign-up in another tab.
    try { sessionStorage.setItem(key, JSON.stringify(chosen())); } catch {}
  }
  function restore() {
    const today = new Date().toISOString().slice(0, 10);
    try { for (const e of JSON.parse(sessionStorage.getItem(key)) ?? []) if (ID.test(e.id) && (e.end ?? e.date) >= today) { known.set(e.id, e); yes.add(e.id); } } catch {}
  }

  async function json(path, signal) {
    const response = await fetch(path, { credentials: "omit", signal });
    if (!response.ok) throw new Error(`events answered ${response.status}`);
    return response.json();
  }
  async function load(query) {
    asking?.abort();
    asking = new AbortController();
    const { signal } = asking;
    const cards = params => json(`/api/events?${new URLSearchParams({ ...params, formato: "json" })}${privacyQuery()}`, signal);
    if (query.ids || new URLSearchParams(location.search).get("agenda") !== "1") return cards(query);
    // Regular searches collapse repeated dates. The agenda deliberately lists them all.
    if (!selection) {
      const lists = await json("/api/v1/agenda.json", signal);
      selection = lists[new URLSearchParams(search)];
      if (!Array.isArray(selection)) return cards(query);
    }
    let offset = Number(query.salto ?? 0);
    const found = [];
    while (!found.length && offset < selection.length) {
      const ids = selection.slice(offset, offset + 20);
      offset += ids.length;
      const page = await cards({ ids: ids.join(",") });
      found.push(...page.structuredContent.events);
    }
    return { asked: { city: search.ciudad, online: search.lugar === "online" },
      structuredContent: { events: found, total: selection.length, next_offset: offset < selection.length ? offset : undefined } };
  }
  async function open(query) {
    stop();
    clear();
    events = [];
    result = null;
    listing = false;
    render();
    try {
      const answer = await load(query);
      asked = answer.asked ?? {};
      present(answer);
      document.title = `${title()} | Spain Tech Events`;
    } catch (error) {
      if (error.name !== "AbortError") present(null);
    }
  }

  const count = (step, about) => window.posthog?.capture?.("card_step", { step, surface: "web", ...about });
  const message = (ids) => signupWords(location.origin, ids);
  const hand = async (words) => { await navigator.clipboard.writeText(words); return "copied"; };
  const at = (lugar, instead) => { const { ciudad, q, ...rest } = search; return `${location.pathname}?${new URLSearchParams({ ...(q && !instead && { q }), ...rest, lugar, ...(idioma && { idioma }) })}`; };
  host = { ...host, at, save, count, message, hand, more: () => load({ ...search, salto: String(result.next_offset) }) };

  // Five bytes for each ten-digit id, so that twenty events make a link that a person can send.
  function idsIn(hash) {
    try {
      const bytes = Uint8Array.from(atob(hash.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
      if (!bytes.length || bytes.length % 5 || bytes.length > 250) return null;
      return Array.from({ length: bytes.length / 5 }, (_, i) => Array.from(bytes.slice(i * 5, i * 5 + 5), (b) => b.toString(16).padStart(2, "0")).join(""));
    } catch { return null; }
  }
  function start() {
    selection = null;
    const ids = location.hash.length > 1 ? idsIn(location.hash.slice(1)) : null;
    const params = new URLSearchParams(location.search);
    search = ids ? { ids: ids.join(",") } : Object.fromEntries(NAMES.map((n) => [n, params.get(n)?.trim().slice(0, 80)]).filter(([, v]) => v));
    form.elements.q.value = search.q ?? "";
    form.elements.lugar.value = search.lugar ?? search.ciudad ?? "";
    open(search);
  }

  const idioma = new URLSearchParams(location.search).get("idioma") ?? "";
  context = { locale: idioma };
  render(); // the page's language
  form.id = "search";
  form.setAttribute("role", "search");
  form.innerHTML = `<label>${t("Tema", "Subject")}<input name="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80"></label>
    <label>${t("Ciudad u online", "City or online")}<input name="lugar" type="search" enterkeyhint="search" autocomplete="off" maxlength="80"></label>
    <button class="button">${t("Buscar", "Search")}</button>`;
  const home = document.createElement("a");
  home.className = "home";
  home.href = "/";
  home.textContent = "Spain Tech Events";
  const privacy = document.createElement("a");
  privacy.className = "home privacy";
  privacy.href = t("/privacidad/", "/en/privacy/");
  privacy.textContent = t("Privacidad", "Privacy");
  document.querySelector("main").append(form, home, privacy);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = Object.fromEntries(["q", "lugar"].map((n) => [n, form.elements[n].value.trim()]).filter(([, v]) => v));
    if (idioma) typed.idioma = idioma;
    history.pushState(null, "", location.pathname + (Object.keys(typed).length ? "?" + new URLSearchParams(typed) : ""));
    document.activeElement?.blur(); // the phone's keyboard would cover the cards
    scrollTo({ top: 0 });
    start();
  });
  addEventListener("popstate", start);
  restore();
  start();
}
