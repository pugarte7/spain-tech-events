import { SITE } from "../api/_discovery.js";
import { creditsOf } from "../api/_credits.js";
import { cardsUrl, where } from "../api/_show.js";

const escape = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const upper = s => s[0].toUpperCase() + s.slice(1);
const home = { es: "/", en: "/en/" };
const kinds = {
  conference: ["Conferencia", "Conference"], talk: ["Charla", "Talk"], workshop: ["Taller", "Workshop"],
  competition: ["Competición", "Competition"], event: ["Evento", "Event"], meetup: ["Meetup", "Meetup"],
  hackathon: ["Hackathon", "Hackathon"], networking: ["Networking", "Networking"], tedx: ["TEDx", "TEDx"],
};
const arrow = '<svg aria-hidden="true" viewBox="0 0 10 10"><path fill="currentColor" d="M3 0h7v7H8V3H7v1H6v1H5v1H4v1H3v1H2v1H0V7h1V6h1V5h1V4h1V3h1V2H3z"/></svg>';

function language(lang) {
  const es = lang === "es", t = (a, b) => es ? a : b;
  const locale = t("es-ES", "en-GB");
  const date = opts => {
    const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...opts });
    return iso => format.format(new Date(iso.slice(0, 10) + "T12:00Z"));
  };
  const time = timeZone => ({
    hour: new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    date: new Intl.DateTimeFormat("sv-SE", { timeZone }),
  });
  return { lang, t, locale, month: date({ month: "long", year: "numeric" }), weekday: date({ weekday: "short" }),
    day: date({ day: "numeric", month: "long" }), mainland: time("Europe/Madrid"), canary: time("Atlantic/Canary") };
}
const languages = { es: language("es"), en: language("en") };

function heading({ city, filter }, { t, lang }) {
  const local = city === "online" ? "online" : city;
  const name = filter?.label[lang];
  const subject = !filter ? t("Eventos tech", "Tech events") : filter.kind === "tema"
    ? t("Eventos de " + name.toLowerCase(), name + " events")
    : ["networking", "tedx"].includes(filter.key) ? t("Eventos de " + (name === "TEDx" ? name : "networking"), name + " events") : name;
  return [subject + (city === "online" ? "" : t(" en", " in")), local || t("España", "Spain")];
}

function summary(page, { t, day }) {
  const count = page.rows.length;
  const free = page.free ? t(`, ${page.free} gratis`, `, ${page.free} free`) : "";
  let total = t("No hay fechas previstas.", "No upcoming events.");
  if (count === 1) total = page.free ? t("1 evento gratis.", "1 free event.") : t("1 evento.", "1 event.");
  if (count > 1) total = count + t(" eventos", " events") + free + ".";
  const next = page.next;
  if (!next) return { text: total, html: total };
  const date = day(next.date), name = next.title.trim(), id = `#e-${next.id}`;
  const text = total + t(` El ${date}, `, ` On ${date}, `) + name;
  // Name the next event when a multi-day event is still running above it.
  if (page.rows[0].started) {
    const link = `<a href="${id}">${escape(name)}</a>`;
    return { text, html: total + t(` El ${date}, ${link}`, ` On ${date}, ${link}`) };
  }
  const link = `<a href="${id}" aria-label="${escape(date + ", " + name)}" title="${escape(name)}">${date}</a>`;
  return { text, html: total + t(` El próximo es el ${link}.`, ` Next event on ${link}.`) };
}

function metadata(page, title, words, { t, lang, month }) {
  const months = [...new Set(page.rows.map(({ e }) => e.date.slice(0, 7)))];
  const dates = months.slice(0, 2).map(key => month(key + "-01"));
  const span = dates.join(t(" y ", " and "));
  const name = span ? title + t(" | Agenda de ", " | ") + span : title + " | Spain Tech Events";
  const description = title + ". " + words;
  return `<title>${escape(name)}</title>
<meta name="description" content="${escape(description)}">${page.indexable ? "" : '\n<meta name="robots" content="noindex">'}
<link rel="canonical" href="${SITE}${page.path[lang]}">
<link rel="alternate" hreflang="es" href="${SITE}${page.path.es}">
<link rel="alternate" hreflang="en" href="${SITE}${page.path.en}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spain Tech Events">
<meta property="og:locale" content="${t("es_ES", "en_GB")}">
<meta property="og:url" content="${SITE}${page.path[lang]}">
<meta property="og:title" content="${escape(name)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${SITE}/${t("og.png", "og-en.png")}?v=2">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Spain Tech Events. ${t("Busca eventos y apúntate con tu agente.", "Find events and sign up with your agent.")}">
<meta name="twitter:card" content="summary_large_image">`;
}

function breadcrumbs(page, pages, { t, lang }) {
  const crumbs = [[t("Inicio", "Home"), home[lang]], [t("Agenda", "Events"), pages[0].path[lang]]];
  if (page.city) crumbs.push([page.city === "online" ? "Online" : page.city,
    pages.find(p => p.city === page.city && !p.filter).path[lang]]);
  if (page.filter) crumbs.push([page.filter.key === "ai" ? t("IA", "AI") : page.filter.label[lang], page.path[lang]]);
  const schema = { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + url })) };
  const links = crumbs.map(([name, url], i) => i === crumbs.length - 1
    ? `<li aria-current="page">${escape(name)}</li>` : `<li><a href="${url}">${escape(name)}</a></li>`);
  return `<nav class="crumbs" aria-label="${t("Ruta", "Breadcrumb")}"><ol>${links.join("")}</ol></nav>
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>`;
}

function cost(e, { t, locale }) {
  if (e.free === true) return t("Gratis", "Free");
  if (e.price_min > 0) {
    const price = e.price_min.toLocaleString(locale, { maximumFractionDigits: 2 });
    return t("Desde ", "From ") + price + " " + (e.currency && e.currency !== "EUR" ? e.currency : "€");
  }
  return e.free === false ? t("De pago", "Paid") : "";
}

function eventRow({ e, url, started }, language) {
  const { t, weekday, day, canary, mainland } = language;
  const clock = e.region === "CN" ? canary : mainland;
  const start = e.start?.includes("T") ? clock.hour.format(new Date(e.start)) : "";
  const end = e.end?.includes("T") ? new Date(e.end) : null;
  const last = end ? clock.date.format(new Date(end - 1)) : e.end;
  const multiple = last > e.date && !(start && end && end - Date.parse(e.start) < 16 * 3600e3);
  const duration = multiple ? t("Hasta el ", "Until ") + day(last) : "";
  const undated = e.date_precision === "month";
  // The heading of the section already says the month.
  const date = undated ? `<time datetime="${e.date.slice(0, 7)}"><b aria-hidden="true">–</b></time>`
    : `<time datetime="${escape(e.start || e.date)}"><span>${weekday(e.date).replace(".", "")}</span><b>${Number(e.date.slice(8))}</b>${start}</time>`;
  const type = t(...(kinds[e.type] ?? kinds.event));
  const place = e.online ? "Online" : where(e) || e.address;
  const status = undated ? t("Día por confirmar", "Day to be confirmed") : started ? t("En curso", "In progress") + (multiple ? t(" hasta el ", " until ") + day(last) : "") : duration;
  const details = [type, cost(e, language), place].filter(Boolean).map(escape).join(" · ");
  const credit = creditsOf(e).map(c => `<a href="${c.url}">${escape(c.name)}</a> (${c.license.replaceAll(" ", " ")})`);
  const source = credit.length ? `<small>${t("Datos de", "Data from")} ${credit.join(", ")}</small>` : "";
  return `<li id="e-${e.id}">${date}<div>
<a class="event" href="${escape(url)}" rel="external noopener">${escape(e.title.trim())}${arrow}</a>
<p>${status ? `${status}<br>` : ""}${details}</p>${source}</div></li>`;
}

function programme(page, language) {
  const months = new Map();
  for (const row of page.rows) {
    const key = row.e.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(row);
  }
  const { t, month } = language;
  const sections = [...months].map(([key, rows]) => `<section class="month" id="m-${key}">
<h2>${upper(month(key + "-01"))}</h2>
<ol>${rows.map(row => eventRow(row, language)).join("\n")}</ol>
</section>`);
  const jump = months.size < 2 ? "" : `<details class="jump" name="browse"><summary>${t("Ir al mes", "Jump to month")}</summary><div>${
    [...months.keys()].map(key => `<a href="#m-${key}">${upper(month(key + "-01"))}</a>`).join("")}</div></details>`;
  return `<div class="programme">${jump}${sections.join("\n")}</div>`;
}

function directory(page, pages, { lang, t }) {
  const available = pages.filter(p => p !== page && (page === pages[0] || p.rows.length));
  const local = available.filter(p => p.city && p.filter && p.city === page.city);
  const cities = available.filter(p => p.city && !p.filter);
  const topic = available.filter(p => !p.city && p.filter?.kind === "tema");
  const type = available.filter(p => !p.city && p.filter?.kind === "tipo");
  const others = available.filter(p => p.city && p.filter && p.filter === page.filter);
  const label = p => p.filter?.label[lang] || (p.city === "online" ? "Online" : p.city);
  const city = p => p.city;
  const list = (title, items, name = label) => items.length ? `<section><h2>${title}</h2><ul>${items.map(item =>
    `<li><a href="${item.path[lang]}">${name(item)}<span>${item.rows.length}</span></a></li>`).join("")}</ul></section>` : "";
  const related = page.filter ? list(page.filter.label[lang] + t(" por ciudad", " by city"), others, city) : "";
  const nearby = page.city ? list(t("Más en ", "More in ") + page.city, local) : "";
  const popular = related + nearby || list(t("Por ciudad", "By city"), cities.slice(0, 6)) + list(t("Por tema", "By topic"), topic.slice(0, 5));
  const links = list(t("Por ciudad", "By city"), cities) + list(t("Por tema", "By topic"), topic) + list(t("Por tipo", "By type"), type);
  // All combinations are reachable from the directory in HTML, including on a phone without JS.
  const groups = page === pages[0] ? cities.map(p =>
    list(p.city, pages.filter(other => other.city === p.city && other.filter))).join("") : "";
  return `<nav class="browse" aria-label="${t("Otras agendas", "More calendars")}">
    <div class="popular">${popular}</div>
    <details name="browse"><summary>${t("Ciudad, tema o tipo", "City, topic or type")}</summary>
      <div class="directory">${page === pages[0] ? "" : `<a class="all" href="${pages[0].path[lang]}">${t("Toda la agenda", "All events")}</a>`}
      ${related}${nearby}${links}${groups}</div>
    </details>
  </nav>`;
}

function actions(page, { lang, t }) {
  const cards = cardsUrl("", { ...page.search, agenda: "1", idioma: lang === "en" && lang });
  return `<div class="actions">
    ${page.rows.length ? `<a class="cards" href="${escape(cards)}"><svg viewBox="0 0 20 18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M0 0h15v3H2v11H0zM5 5h15v13H5zm2 2v9h11V7z"/></svg>${t("Ver en tarjetas", "View cards")}</a>` : ""}
    <a class="agent" href="${home[lang]}#setup" data-mcp="${SITE}/mcp">
      <svg viewBox="0 0 17 17" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M1 0h11v4h4v13H5v-4H1zM3 2v9h2V4h5V2zm4 4v9h7V6z"/></svg>
      <span aria-live="polite">${t("Usar con mi agente", "Use with my agent")}</span>
    </a>
  </div>`;
}

export function agendaHtml(page, pages, lang) {
  const language = languages[lang], { t } = language;
  const [subject, place] = heading(page, language);
  const intro = summary(page, language);
  const swap = code => `<a lang="${code}" hreflang="${code}" href="${page.path[code]}"${lang === code ? ' aria-current="true"' : ""} aria-label="${code === "es" ? "Español" : "English"}">${code.toUpperCase()}</a>`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#faf6ee">
${metadata(page, subject + " " + place, intro.text, language)}
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/agenda.css">
<script src="/count.js" defer></script>
<link rel="modulepreload" href="/code.js">
<script type="module" src="/agenda.js"></script>
</head>
<body id="top">
<a class="skip" href="#dates">${t("Saltar a los eventos", "Skip to events")}</a>
<header>
  <a class="brand" href="${home[lang]}"><img src="/bit.png" width="32" height="32" alt="">Spain Tech Events</a>
  <nav class="language" aria-label="${t("Idioma", "Language")}">${swap("es")}<span aria-hidden="true">/</span>${swap("en")}</nav>
</header>
<main>
${breadcrumbs(page, pages, language)}
<div class="intro">
  <div><h1>${escape(subject)} <span id="subject">${escape(place)}</span></h1>
  <p>${intro.html}</p></div>
  ${actions(page, language)}
</div>
<div class="calendar" id="dates">
  ${directory(page, pages, language)}
  ${programme(page, language)}
</div>
</main>
<footer><a href="${home[lang]}">Spain Tech Events</a><a href="/notices.txt">${t("Fuentes y licencias", "Sources and licences")}</a><a href="${t("/privacidad/", "/en/privacy/")}">${t("Privacidad", "Privacy")}</a><a href="#top">${t("Volver arriba", "Back to top")} ↑</a></footer>
</body>
</html>
`;
}
