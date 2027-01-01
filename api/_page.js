// What the agendas and the pages of the events share: the head, the header and the footer.
import { SITE } from "./_discovery.js";

export const escape = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const upper = s => s[0].toUpperCase() + s.slice(1);
export const home = { es: "/", en: "/en/" };
const share = {
  es: { path: "/og.png?v=2", alt: "Spain Tech Events. Busca eventos y apúntate con tu agente." },
  en: { path: "/og-en.png?v=2", alt: "Spain Tech Events. Find events and sign up with your agent." },
};
export const words = lang => (es, en) => lang === "es" ? es : en;
export const jsonLd = data => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...data }).replaceAll("<", "\\u003c")}</script>`;

/** `image` is the preview a chat or a social network shows, { path, alt }, and `name` its title there. */
export function metadata({ path, title, name = title, description, indexable = true, image }, lang) {
  const t = words(lang), { path: picture, alt } = image ?? share[lang];
  return `<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">${indexable ? "" : '\n<meta name="robots" content="noindex">'}
<link rel="canonical" href="${SITE}${path[lang]}">
<link rel="alternate" hreflang="es" href="${SITE}${path.es}">
<link rel="alternate" hreflang="en" href="${SITE}${path.en}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spain Tech Events">
<meta property="og:locale" content="${t("es_ES", "en_GB")}">
<meta property="og:url" content="${SITE}${path[lang]}">
<meta property="og:title" content="${escape(name)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${SITE}${picture}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(alt)}">
<meta name="twitter:card" content="summary_large_image">`;
}

/** The way here: names and paths, the page itself the last. `below` is a page that its own heading names. */
export function breadcrumbs(crumbs, lang, below) {
  const links = crumbs.map(([name, url], i) => i === crumbs.length - 1 && !below
    ? `<li aria-current="page">${escape(name)}</li>` : `<li><a href="${url}">${escape(name)}</a></li>`);
  return `<nav class="crumbs" aria-label="${words(lang)("Ruta", "Breadcrumb")}"><ol>${links.join("")}</ol></nav>
${jsonLd({ "@type": "BreadcrumbList",
    itemListElement: [...crumbs, ...(below ? [below] : [])].map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + url })) })}`;
}

/** `skip` is where the link for keyboards goes and its words, and `name` the files of its style and script. */
export function pageHtml({ path, head, main, name, skip }, lang) {
  const t = words(lang);
  const swap = code => `<a lang="${code}" hreflang="${code}" href="${path[code]}"${lang === code ? ' aria-current="true"' : ""} aria-label="${code === "es" ? "Español" : "English"}">${code.toUpperCase()}</a>`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#faf6ee">
${head}
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/agenda.css">${name === "agenda" ? "" : `\n<link rel="stylesheet" href="/${name}.css">`}
<script src="/count.js" defer></script>
${name === "agenda" ? '<link rel="modulepreload" href="/code.js">\n' : ""}<script type="module" src="/${name}.js"></script>
</head>
<body id="top">
<a class="skip" href="#${skip[0]}">${skip[1]}</a>
<header>
  <a class="brand" href="${home[lang]}"><img src="/bit.png" width="32" height="32" alt="">Spain Tech Events</a>
  <nav class="language" aria-label="${t("Idioma", "Language")}">${swap("es")}<span aria-hidden="true">/</span>${swap("en")}</nav>
</header>
<main>
${main}
</main>
<footer><a href="${home[lang]}">Spain Tech Events</a><a href="/notices.txt">${t("Fuentes y licencias", "Sources and licences")}</a><a href="${t("/privacidad/", "/en/privacy/")}">${t("Privacidad", "Privacy")}</a><a href="#top">${t("Volver arriba", "Back to top")} ↑</a></footer>
</body>
</html>
`;
}
