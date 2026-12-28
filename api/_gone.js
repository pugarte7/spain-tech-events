// The address of an event whose page the site no longer has: it has ended, or its organiser took it
// down. A shared link says so and leads to the rest, instead of failing.
import { EVENT_ID, eventPaths } from "./_discovery.js";
import { escape, metadata, pageHtml, words } from "./_page.js";

const PATH = /^\/(evento|en\/event)\/([^/]+)(\/(?:index\.html)?)?$/;

/** A Response for the address of an event, null for any other. */
export function gone(pathname) {
  const [, kind, id, slash] = PATH.exec(pathname) ?? [];
  if (!EVENT_ID.test(id ?? "")) return null;
  const lang = kind === "evento" ? "es" : "en", path = eventPaths(id), t = words(lang);
  // Some chats cut the last slash of a link.
  if (!slash) return new Response(null, { status: 308, headers: { location: path[lang] } });
  const title = t("Este evento ya no está en la agenda", "This event is no longer listed");
  const text = t("Ha terminado o quien lo organizaba lo ha retirado.", "It has ended, or its organiser has taken it down.");
  return new Response(pageHtml({ path, name: "event", skip: ["event", t("Saltar al contenido", "Skip to content")],
    head: metadata({ path, title: `${title} | Spain Tech Events`, name: title, description: text, indexable: false }, lang),
    main: `<div class="gone" id="event"><h1>${escape(title)}</h1><p>${escape(text)}</p><a class="go" href="${t("/eventos/", "/en/events/")}">${t("Ver la agenda", "See all events")}</a></div>` }, lang),
  { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
