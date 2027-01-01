// Missing detail pages do not imply that an event has ended. Give no
// destination, metadata or alternate for the requested identifier.
import { EVENT_ID, eventPaths } from "./_discovery.js";
import { pageHtml, words } from "./_page.js";

const PATH = /^\/(evento|en\/event)\/([^/]+)(\/(?:index\.html)?)?$/;

export function gone(pathname) {
  const [, kind, id, slash] = PATH.exec(pathname) ?? [];
  if (!EVENT_ID.test(id ?? "")) return null;
  const lang = kind === "evento" ? "es" : "en", t = words(lang);
  // Mirror the trailing-slash redirect at the edge for local previews.
  if (!slash) return new Response(null, { status: 308, headers: { location: eventPaths(id)[lang] } });
  const title = t("Ficha no disponible", "Event page unavailable");
  const path = { es: "/eventos/", en: "/en/events/" };
  return new Response(pageHtml({ path, name: "event", skip: ["event", t("Saltar al contenido", "Skip to content")],
    head: `<title>${title} | Spain Tech Events</title>\n<meta name="robots" content="noindex">`,
    main: `<div class="gone" id="event"><h1>${title}</h1><a class="go" href="${path[lang]}">${t("Ver la agenda", "See all events")}</a></div>` }, lang),
  { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" } });
}
