// Render only the reviewed projection. The index's titles, descriptions, images,
// community, ticket links and other enrichments do not belong on these pages.
import { SITE, eventPaths } from "../api/_discovery.js";
import { saraoLink } from "../api/_sarao.js";
import { card } from "./card-words.mjs";
import { breadcrumbs, escape, jsonLd, metadata, pageHtml, upper, words } from "../api/_page.js";
import { invite } from "../web/calendar.js";

const licence = "https://creativecommons.org/licenses/by/4.0/";

function dates(event, lang) {
  const t = words(lang), { days, hours } = card[lang].dates(event);
  const format = new Intl.DateTimeFormat(t("es-ES", "en-GB"), { timeZone: "UTC", day: "numeric", month: "long", year: "numeric",
    ...(days.length === 1 && { weekday: "long" }) });
  const [first, last] = days.map(day => new Date(day + "T12:00Z"));
  return { day: upper(last ? format.formatRange(first, last) : format.format(first)),
    hours: hours || (event.conflicting ? t("Consulta la hora en Sarao", "Check the time on Sarao") : t("Hora por confirmar", "Time to be confirmed")) };
}

function signUp(event, lang) {
  const t = words(lang);
  const status = {
    waitlist: t("Solo lista de espera", "Waiting list only"),
    approval: t("Requiere aprobación", "Approval required"),
    selection: t("Con selección previa", "Selection required"),
    pending: t("Por anunciar", "To be announced"),
    email: t("Confirmación por correo", "Confirmation by email"),
    advance: t("Reserva previa", "Advance booking"),
  }[event.signup];
  if (!event.deadline) return [status ?? t("Consulta las plazas en Sarao", "Check availability on Sarao")];
  const date = card[lang].onDay(event.deadline, { day: "numeric", month: "long" });
  return [status ?? t("Fecha límite", "Deadline"), status ? t("Hasta el ", "By ") + date : date];
}

// Only mark up public events with a confirmed physical address. No ticket
// offer, seat count, availability or scheduled status is inferred from a URL.
function schema(event, lang, summary, image) {
  if (!event.address || !event.venue || event.private || event.conflicting || event.deadline ||
      (event.signup && !["advance", "email"].includes(event.signup))) return "";
  return jsonLd({ "@type": "Event", name: event.title, url: SITE + eventPaths(event.id)[lang], image: [SITE + image],
    description: summary, startDate: event.start, ...(event.end && { endDate: event.end }),
    location: { "@type": "Place", name: event.venue, address: { "@type": "PostalAddress",
      streetAddress: event.address, addressLocality: event.city, addressCountry: "ES" } },
    ...(event.free && { isAccessibleForFree: true }) });
}

export function eventHtml(event, lang, { trail, image, generated }) {
  const t = words(lang), says = card[lang], path = eventPaths(event.id);
  const { title, city, venue, address } = event, { day, hours } = dates(event, lang);
  const url = saraoLink(event.slug, lang);
  const kind = says.named(says.TYPES, event.type);
  const cost = says.price(event);
  const fee = event.discount ? t("General 4 €, reducida 3 € y exenciones", "Standard €4, reduced €3 and exemptions") : cost;
  const place = [venue, address, event.private && t("Dirección al inscribirse", "Address after registration")].filter(Boolean).join(", ");
  const languages = { en: t("Inglés", "English"), es: t("Español", "Spanish"), both: t("Español e inglés", "Spanish and English") };
  const registration = signUp(event, lang);
  const rows = [
    [t("Cuándo", "When"), day, hours],
    [t("Dónde", "Where"), city, place || t("Sede por confirmar", "Venue to be confirmed")],
    [t("Precio", "Price"), fee || t("Sin publicar", "Not announced")],
    [t("Inscripción", "Registration"), ...registration],
    [t("Edad", "Age"), event.age && (event.age === "adult" ? t("Mayores de edad", "Adults only") : t("De 18 a 35 años", "Ages 18 to 35"))],
    [t("Idioma", "Language"), languages[event.language]],
  ].filter(([, value]) => value);
  const summary = [title, day, hours, city, venue, fee, ...(event.signup || event.deadline ? registration : []), "Sarao"].filter(Boolean).join(" · ");
  // Keep the calendar independent of the general index too.
  const source = t("Datos adaptados de", "Data adapted from") + " Sarao (https://saraoia.com) · CC BY 4.0 " + licence;
  const calendar = invite({ ...event, url, source }, new Date(generated));
  return pageHtml({ path, name: "event", skip: ["event", t("Saltar al evento", "Skip to the event")],
    head: metadata({ path, title: `${title} · ${city}, ${day} | Spain Tech Events`, description: summary, name: title,
      image: { path: image, alt: summary } }, lang),
    main: `${breadcrumbs(trail, lang, [title, path[lang]])}
${schema(event, lang, summary, image)}
<article class="one" id="event">
  <div class="name"><h1${title.length > 50 ? ' class="long"' : ""}>${says.text(title)}</h1>
    <p>${kind} · ${event.hybrid ? t("Presencial y online", "In person and online") : t("Presencial", "In person")}</p></div>
  <div class="data">
    <dl>${rows.map(([name, value, more]) => `<div><dt>${name}</dt><dd>${says.text(value)}${more ? `<span>${says.text(more)}</span>` : ""}</dd></div>`).join("\n")}</dl>
    <a class="go" href="${escape(url)}" rel="external noopener" data-event="${event.id}">${t("Ver el evento en Sarao", "View event on Sarao")} ↗</a>
    <p class="also"><a href="data:text/calendar;charset=utf-8,${encodeURIComponent(calendar)}" download="spain-tech-events-${event.id}.ics">${t("Añadir al calendario", "Add to calendar")}</a></p>
  </div>
  <div class="about">
    <p>${t("Datos de", "Data from")} <a href="https://saraoia.com">Sarao</a>, ${t("la agenda de encuentros de IA en España.", "the calendar of AI meetups in Spain.")}</p>
    <small><a href="${licence}" rel="license">CC BY 4.0</a> · ${t("Hemos resumido los datos y adaptado el formato de las fechas. La ilustración es nuestra.", "We summarised the data and reformatted the dates. The illustration is ours.")}</small>
  </div>
</article>` }, lang);
}
