// The page of one event: what the index knows of it, for people, for search engines and for the
// networks that draw a preview, with the way to the organiser's own page.
import { SITE, eventPaths } from "../api/_discovery.js";
import { dayOf } from "../api/_events.js";
import { card } from "./card-words.mjs";
import { breadcrumbs, escape, home, jsonLd, metadata, pageHtml, upper, words } from "../api/_page.js";

// The sites where people sign up, by the name everyone calls them.
const PLATFORMS = { "meetup.com": "Meetup", "luma.com": "Luma", "lu.ma": "Luma", "eventbrite.es": "Eventbrite", "eventbrite.com": "Eventbrite" };
const SHUT = new Set(["closed", "full", "not_open_yet"]);

function dates(event, lang) {
  const t = words(lang), says = card[lang], { days, hours, month } = says.dates(event);
  if (month) return { day: upper(month), hours: upper(t("día por confirmar", "day to be confirmed")) };
  const format = new Intl.DateTimeFormat(t("es-ES", "en-GB"), { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", ...(days.length === 1 && { weekday: "long" }) });
  const [first, last] = days.map(day => new Date(day + "T12:00Z"));
  return { day: upper(last ? format.formatRange(first, last) : format.format(first)),
    hours: hours && hours + (event.region === "CN" && !event.online ? t(" (hora canaria)", " (Canary Islands time)") : "") };
}

function facts(event, lang) {
  const t = words(lang), says = card[lang], { spots_left: left, capacity: room } = event;
  const { day, hours } = dates(event, lang), { city, full } = says.place(event), cost = says.price(event);
  const spoken = event.language_basis === "stated" ? (event.languages ?? []).map(key => says.named(says.LANGUAGES, key) ?? key) : [];
  const dayName = value => says.onDay(dayOf(value), { day: "numeric", month: "long" });
  const signup = says.named(says.SIGNUP, event.registration) ?? (event.approval ? t("Con aprobación", "By approval") : "");
  return [
    [t("Cuándo", "When"), day, hours],
    [t("Dónde", "Where"), event.online && city !== "Online" ? `Online, ${city}` : city || t("Lugar por confirmar", "Place to be confirmed"), full],
    [t("Precio", "Price"), cost && (event.price_min > 0 && !event.free ? t("Desde ", "From ") : "") + cost],
    [t("Plazas", "Places"), left === 0 ? t("No quedan", "None left") : left ? says.many(left) + (room ? t(` libres de ${says.many(room)}`, ` left of ${says.many(room)}`) : t(" libres", " left")) : room && says.many(room)],
    [t("Inscripción", "Sign-up"), [signup, event.signup_until && t("hasta el ", "until ") + dayName(event.signup_until)].filter(Boolean).join(", ")],
    [t("Requisitos", "Requirements"), says.plain(event.requirements)],
    [t("Idioma", "Language"), spoken.length && new Intl.ListFormat(lang).format(spoken)],
    [t("Nivel", "Level"), event.level && (says.named(says.LEVELS, event.level) ?? t("Todos", "All"))],
    [t("Edad", "Age"), event.min_age && (event.max_age ? t(`De ${event.min_age} a ${event.max_age} años`, `${event.min_age} to ${event.max_age}`) : t(`Desde ${event.min_age} años`, `${event.min_age} and over`))],
    [t("Incluye", "Includes"), [event.food && t("comida", "food"), event.certificate && t("certificado", "certificate")].filter(Boolean).join(t(" y ", " and "))],
    [t("Ponencias", "Talks"), event.cfp_status === "open" && event.cfp_end && t("Propuestas hasta el ", "Proposals until ") + dayName(event.cfp_end)],
  ].filter(([, value]) => value).map(([name, value, more]) => [name, upper(value), more]);
}

/** Where the button goes and what it says: to sign up, or to the event's page when there is nothing to fill in. */
function way(event, lang) {
  const t = words(lang), says = card[lang], url = says.safe(event.register_url) ?? says.safe(event.url);
  if (!url) return null;
  const host = says.hostOf(url), platform = PLATFORMS[host];
  return { url, label: platform && !SHUT.has(event.registration) && event.spots_left !== 0 ? t("Apuntarse en ", "Sign up on ") + platform : t("Ver en ", "View on ") + (platform ?? host) };
}

// https://developers.google.com/search/docs/appearance/structured-data/event
function schema(event, lang, { title, about, image }) {
  if (event.date_precision === "month") return ""; // it needs a day, and nobody has said which
  const says = card[lang], url = SITE + eventPaths(event.id)[lang], to = says.safe(event.register_url) ?? says.safe(event.url);
  const { city } = says.place(event), place = !event.online || event.city;
  const venue = place && { "@type": "Place", name: says.plain(event.venue) || city || "España", address: { "@type": "PostalAddress",
    ...(event.address && { streetAddress: says.plain(event.address) }), ...(event.city && { addressLocality: event.city }), ...(event.region_name && { addressRegion: event.region_name }), addressCountry: "ES" } };
  const online = event.online && { "@type": "VirtualLocation", url: to };
  const priced = event.free === true || event.price_min > 0;
  return jsonLd({ "@type": "Event", name: title, url, image: [SITE + image], ...(about && { description: about }), startDate: event.start, ...(event.end && { endDate: event.end }),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: `https://schema.org/${online && venue ? "Mixed" : online ? "Online" : "Offline"}EventAttendanceMode`,
    location: online && venue ? [venue, online] : online || venue, ...(event.organizer && { organizer: { "@type": "Organization", name: says.plain(event.organizer) } }),
    ...(event.free != null && { isAccessibleForFree: event.free }),
    ...(priced && to && { offers: { "@type": "Offer", url: to, price: event.free ? 0 : event.price_min, priceCurrency: event.currency ?? "EUR",
      availability: `https://schema.org/${event.spots_left === 0 || event.registration === "full" ? "SoldOut" : "InStock"}` } }) });
}

const short = (text, most) => text.length <= most ? text : text.slice(0, most).replace(/[\s,.;:·–-]*\s\S*$/, "") + "…";

/** `event` is as eventDetails gives it, `trail` the pages of the agenda above it and `image` the path of its preview. */
export function eventHtml(event, lang, { trail, image }) {
  const t = words(lang), says = card[lang], path = eventPaths(event.id);
  const title = says.titleOf(event), about = says.plain(event.description), { day, hours } = dates(event, lang), { city } = says.place(event);
  const rows = facts(event, lang), go = way(event, lang), talk = event.cfp_status === "open" && says.safe(event.cfp_url);
  const summary = [[day, hours].filter(Boolean).join(", "), city, says.price(event)].filter(Boolean).join(" · ");
  const by = event.community_id ? `<a href="${home[lang]}?community=${event.community_id}">${escape(event.community)}</a>`
    : event.organizer && event.organizer !== event.title ? says.text(event.organizer) : "";
  const credits = (event.credits ?? []).map(c => `<a href="${c.url}">${escape(c.name)}</a> (${c.license.replaceAll(" ", " ")})`);
  const notes = [event.source_stale && t("Datos de una lectura anterior. Compruébalos en la web de quien organiza.", "From an earlier reading. Check them on the organiser’s page."),
    credits.length && `${t("Datos de", "Data from")} ${credits.join(", ")}`].filter(Boolean);
  const kind = says.named(says.TYPES, says.typeOf(event));
  return pageHtml({ path, name: "event", skip: ["event", t("Saltar al evento", "Skip to the event")],
    head: metadata({ path, title: `${title} | Spain Tech Events`, description: about ? `${summary}. ${short(about, 200)}` : summary, name: title, image: { path: image, alt: `${title}. ${summary}` } }, lang),
    main: `${breadcrumbs(trail, lang, [title, path[lang]])}
${schema(event, lang, { title, about, image })}
<article class="one" id="event">
  <div class="name"><h1${title.length > 60 ? ' class="long"' : ""}>${says.text(title)}</h1>
  <p>${kind}${by ? `${t(". Organiza ", " by ")}${by}` : ""}</p></div>
  <div class="data">
    <dl>${rows.map(([name, value, more]) => `<div><dt>${name}</dt><dd>${says.text(value)}${more ? `<span>${says.text(more)}</span>` : ""}</dd></div>`).join("\n")}</dl>
    ${go ? `<a class="go" href="${escape(go.url)}" rel="external noopener" data-event="${event.id}">${escape(go.label)}</a>` : ""}
    <p class="also">${event.date_precision === "month" ? "" : `<a href="/api/events?calendario=${event.id}" data-calendar>${t("Añadir al calendario", "Add to calendar")}</a>`}${talk ? `<a href="${escape(talk)}" rel="external noopener">${t("Proponer una charla", "Submit a talk")}</a>` : ""}</p>
  </div>
  <div class="about">${about ? `<p>${says.text(event.description)}</p>` : ""}${notes.map(note => `<small>${note}</small>`).join("")}</div>
</article>` }, lang);
}
