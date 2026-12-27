// Calendars of chambers of commerce, technology parks, clusters and regional
// agencies. Each lists a few events, mostly in provinces with no meetups, so
// one source reads them all, every host at its own pace and at the same time.
import { cityIn, dayOf, norm, regionOf } from "../classify.mjs";
import { inSpain } from "../coverage.mjs";
import { textOf as plainText } from "../html.mjs";
import { jsonLd } from "../http.mjs";
import { municipality } from "../../api/_municipalities.js";

// Accents that lib/html.mjs leaves encoded, all in Catalan pages.
const ACCENTS = { agrave:"à", egrave:"è", ograve:"ò", iuml:"ï", ccedil:"ç", middot:"·", ldquo:"“", rdquo:"”", lsquo:"‘", hellip:"…" };
const textOf = (html) => plainText(String(html ?? "").replace(/&(\w+);/g, (entity, name) => ACCENTS[name] ?? entity));

// --- Which events are technology -----------------------------------------------------

const SUBJECT = new RegExp("^go(?=:| per)|\\b(?:" + [
  "ia", "ai", "intel.?ligencia artificial", "inteligencia artificial", "chatgpt", "codex", "claude", "copilot", "gemini", "prompts?",
  "chatbots?", "xatbots?", "agent[es]?s (?:de ia|d'ia|autonoms)", "vibe coding", "machine learning", "n8n", "power automate", "automatizacion digital",
  "python", "java", "javascript", "php", "sql", "mysql", "postgresql", "html", "css", "git", "github", "app inventor", "logica de la programacio",
  "docker", "kubernetes", "aws", "azure", "linux", "cisco", "wireshark", "cibersegur\\w+", "scrum",
  "wordpress", "woocommerce", "shopify", "figma", "(?:pagines|paginas) web", "power bi", "looker studio", "big data", "bases? de dades",
  "unity", "blender", "qgis", "impresion 3d", "internet de las cosas", "realidad virtual", "robotica", "arduino",
].join("|") + ")\\b");
const EVERYDAY = new RegExp("\\b(?:" + [
  "excel", "word", "power ?point", "onedrive", "onenote", "office", "ofimatica", "365", "access", "canva", "photoshop", "illustrator", "adobe",
  "instagram", "facebook", "tiktok", "linkedin", "youtube", "rrss", "(?:redes sociales|xarxes socials)", "social media", "seo", "aiseo", "geo",
  "ads", "publici\\w+", "mar(?:k|qu)eting", "branding", "copywriting", "storytelling", "podcasts?", "embut", "crm", "presentacion\\w*", "traductor",
].join("|") + ")\\b");
function technical(title) {
  const words = norm(title).replace(/l·l/g, "ll");
  return SUBJECT.test(words) && !EVERYDAY.test(words);
}
// The index reads topics in Spanish and English.
const spanish = (title) => /intel.ligència artificial/i.test(title) ? { keywords:"inteligencia artificial" } : {};

// Beyond a course on a technical subject: startups, deep tech and robots.
const BROAD = /\b(?:tecnolog\w+|tech|deep ?tech|startups?|spin-?offs?|hackath?on\w*|software|digital europe|robot\w*|drones?|semiconductor\w*|microelectronica|fotonica|cuantic\w+|quantum|pos(?:t)?cuantica|blockchain|contrasenas|ciberataques?|phishing|biosensor\w*|new ?space|satellites?|open innovation|automatizacion\w*|automatitzacio\w*|automatiza|dades|datos|videojuegos?|videojocs)\b/;
// Trade missions, deadlines, prizes and the shop floor share the same calendars.
const OTHER = /\b(?:convocatorias?|convocatories|premios?|premis?|cierre|plazo|ferias?|fires?|fira|misio(?:n|nes)|missions?|missio|pabellon|stand|exporta\w*|exterior|exportador\w*|agricol\w+|vinos?|wine|tiktok|instagram|seo|redes sociales|marketing|plan basico|plan avanzado|mascot\w+|ninos|ninas|infantil|familia\w*|extraescolar|navidad|habilidades para la vida|campamento|casal|proteccion de datos|recursos humanos)\b/;
export const relevant = (title) => {
  const words = norm(title);
  return !OTHER.test(words) && (technical(title) || BROAD.test(words));
};

// --- Dates as people write them ------------------------------------------------------

const MONTHS = { ene:1, gen:1, jan:1, feb:2, mar:3, abr:4, apr:4, may:5, mai:5, jun:6, jul:7, ago:8, aug:8, set:9, sep:9, oct:10, nov:11, dic:12, des:12, dec:12 };
const WRITTEN = new RegExp(String.raw`\b(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s*(?:de\s+|d['’]\s*)?(${Object.keys(MONTHS).join("|")})[a-zç]*\.?,?(?:\s*(?:del?\s+)?(20\d\d))?`, "g");
const NUMERIC = /\b(\d{1,2})[./](\d{1,2})[./](20\d\d|\d\d)\b/g;
const day = (y, m, d) => {
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(iso) ? iso : null;
};
/** "14/01/2027", "14.01.27", "28 – 29 enero, 2027" or "Del 3 al 24 de febrero de 2027" as [start, end], or null.
 * A day with no year takes it from the date that follows; with none there it is not a date. */
export function dates(text) {
  const plain = norm(text), found = [];
  for (const [, d, m, y] of plain.matchAll(NUMERIC)) found.push(day(y.length === 2 ? `20${y}` : y, m, d));
  if (!found.length) {
    const written = [...plain.matchAll(WRITTEN)].map(([, d, last, month, y]) => ({ d, last, m:MONTHS[month], y:Number(y) || null }));
    written.forEach((date, i) => {
      const next = written.slice(i + 1).find((other) => other.y);
      const y = date.y ?? (next && (date.m > next.m ? next.y - 1 : next.y));
      if (!y) return;
      found.push(day(y, date.m, date.d));
      if (date.last) found.push(day(y, date.m, date.last));
    });
    const sameMonth = plain.match(/\bdel? (\d{1,2}) al? (\d{1,2}) /);
    if (sameMonth && found.length === 1 && found[0]?.endsWith(sameMonth[2].padStart(2, "0"))) found.unshift(`${found[0].slice(0, 8)}${sameMonth[1].padStart(2, "0")}`);
  }
  const days = found.filter(Boolean).sort();
  return days.length ? [days[0], days.at(-1)] : null;
}
/** Start and end with the hours when the text gives them. */
export function schedule(text) {
  const days = dates(text);
  if (!days) return null;
  const hours = [...text.replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, " ").matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g)].map(([, h, m]) => `T${h.padStart(2, "0")}:${m}`);
  // "10:00 - 14:00 y 15:00 - 17:00" ends at five.
  const from = hours[0], to = hours.length > 1 ? hours.at(-1) : null;
  return from ? { start:days[0] + from, end:to ? days[1] + to : days[1] > days[0] ? days[1] : null } : { start:days[0], end:days[1] };
}

// --- The Events Calendar, a WordPress plugin with a public API ------------------------

const API = "/wp-json/tribe/events/v1/events?per_page=50&start_date=";
const REMOTE = /\b(?:online|on line|en linea|en linia|webinar|virtual|zoom|teams)\b/;
// "Tu tienda online" is what a talk is about, not where it happens.
const REMOTE_TITLE = /\bwebinars?\b|\((?:online|en lini?e?a)\)|\b(?:jornada|taller|curso|sesion|sessio|charla|formacion|masterclass) (?:online|en linea|en linia|virtual)\b/;
export function tribeEvents(data, site, today) {
  if (!Array.isArray(data?.events)) throw new Error("no events API");
  return data.events.flatMap((e) => {
    const title = textOf(textOf(e.title)), venue = Array.isArray(e.venue) ? {} : e.venue ?? {};
    const start = String(e.start_date ?? "").slice(0, 16).replace(" ", "T"), end = String(e.end_date ?? "").slice(0, 16).replace(" ", "T");
    const wholeDay = e.all_day || (start.endsWith("T00:00") && /T(?:00:00|23:59)$/.test(end));
    if (start.slice(0, 10) < today || !(site.all ? !OTHER.test(norm(title)) : relevant(title))) return [];
    // Programmes with no date yet are filed under New Year's Day.
    if (wholeDay && start.slice(5, 10) === "01-01") return [];
    // A date held for something still to be scheduled is not a date.
    if (/fecha (?:definitiva|por (?:confirmar|determinar))/i.test(textOf(e.description))) return [];
    const country = textOf(venue.country), place = textOf(venue.venue), city = textOf(venue.city);
    if (country && !inSpain(norm(country).replace("espanya", "españa"))) return [];
    const online = REMOTE_TITLE.test(norm(title)) || REMOTE.test(norm(`${place} ${city}`));
    const town = city && (cityIn(city) ?? city);
    return [{ source_id:`${site.host}:${e.id}`, title, url:e.url, start:wholeDay ? start.slice(0, 10) : start, end:wholeDay ? end.slice(0, 10) : end,
      online, city:online ? null : town || cityIn(place) || (place && site.city) || null, region_hint:site.region,
      venue:online || cityIn(place) === place ? null : place || null, address:online ? null : textOf(venue.address) || null,
      description:textOf(e.excerpt || e.description) }];
  });
}
const tribe = (host, organizer, region, more) => ({ host, organizer, region, ...more, tz:region === "CN" ? "Atlantic/Canary" : undefined,
  read:async (ask, site, today) => tribeEvents(await ask.json(`https://${host}${API}${today}`), site, today) });

// --- schema.org events in the listing itself -----------------------------------------

export function schemaEvents(html, site, today) {
  if (!site.is.test(html)) throw new Error("no calendar in the page");
  return jsonLd(html).filter((n) => [n["@type"]].flat().some((t) => /Event$/.test(t))).flatMap((n) => {
    const title = textOf(textOf(n.name)), url = n.url ?? site.link?.(html, n.name);
    const [start, end] = [n.startDate, n.endDate].map((d) => String(d ?? "").replaceAll("/", "-").replace(/T(?:00:00:00|23:59:59).*$/, ""));
    const place = textOf(n.location?.name), address = n.location?.address ?? {};
    const country = typeof address.addressCountry === "string" ? address.addressCountry : null;
    if (!url || !start || start.slice(0, 10) < today || !relevant(title) || (country && !inSpain(country)) || /\((?:alemania|francia|italia|portugal|reino unido|ee\.? ?uu\.?)\)/i.test(place)) return [];
    const online = /OnlineEvent/.test(n.eventAttendanceMode) || REMOTE.test(norm(place));
    const town = textOf(address.addressLocality);
    return [{ source_id:url, title, url, start, end:end || null, online, region_hint:site.region,
      city:online ? null : regionOf(town) ? town : site.places?.find(([re]) => re.test(place))?.[1] ?? cityIn(place) ?? null,
      venue:online ? null : place || null }];
  });
}

// --- Cards written by hand -----------------------------------------------------------

/** One record per card: a link, its title, a date and, if the card has it, the place. */
export function cardEvents(html, site, today) {
  const cards = html.split(site.card).slice(1);
  if (!cards.length && !site.is.test(html)) throw new Error("no calendar in the page");
  return cards.flatMap((card) => {
    const link = card.match(site.title);
    const [, from, to] = site.when ? card.match(site.when)?.[1].match(/datetime="([^"/]+)\/([^"]+)"/) ?? [] : [];
    const when = from ? { start:from, end:to } : schedule(site.when ? textOf(card.match(site.when)?.[1]).replace(/ h\b/g, "") : textOf(card));
    if (!link || !when || when.start.slice(0, 10) < today) return [];
    const { href, name } = link.groups;
    const title = textOf(name), url = new URL(href.trim().replace(/&amp;/g, "&"), site.url);
    url.searchParams.delete("backToSearch");
    if (!(site.keep ?? relevant)(title, textOf(card), url)) return [];
    const place = site.place?.(card, title);
    if (site.place && !place) return [];
    return [{ source_id:`${url.host}${url.pathname}:${when.start}`, title, url:url.href, ...when, online:false, region_hint:site.region, ...place }];
  });
}
const text = (card, re) => textOf(card.match(re)?.[1]);
const web = (url, organizer, region, more) => ({ url, host:new URL(url).host, organizer, region, ...more,
  read:async (ask, site, today) => {
    const events = [];
    for (let page = 1; page <= (site.pages ?? 1); page++) {
      const html = await ask.text(page === 1 ? url : `${url}?page=${site.page?.(page) ?? page}`);
      const found = (site.schema ? schemaEvents : cardEvents)(html, site, today);
      events.push(...found);
      if (site.last?.(html, today, page)) break;
    }
    if (!site.detail) return events;
    // The listing has no place or hours. Without them the event does not come in.
    const complete = [];
    for (const event of events.slice(0, 20)) {
      const facts = site.detail(await ask.text(event.url), event);
      if (facts) complete.push({ ...event, ...facts });
    }
    return complete;
  } });

/** The "Ubicación" block of a secpho event and the hours beside its weekday. */
export function secphoFacts(html, event) {
  const page = textOf(html), at = page.lastIndexOf("Ubicación");
  const block = at < 0 ? "" : page.slice(at, at + 400);
  const online = /formato virtual|se realizarán online|formato online/i.test(block);
  const city = online ? null : cityIn(block.split("Registro")[0]);
  if (!online && !city) return null;
  const [, from, to] = page.match(/(?:lunes|martes|miércoles|jueves|viernes) \d{1,2} de \p{L}+ (?:de 20\d\d )?(?:de|a las) (\d\d:\d\d)(?: h a (\d\d:\d\d))?/iu) ?? [];
  const date = event.start.slice(0, 10);
  return { online, city, start:from ? `${date}T${from}` : date, end:to ? `${date}T${to}` : null,
    registration:/exclusiva para los (?:socios|miembros)/i.test(block) ? "members_only" : null, ...(/evento es gratuita/.test(block) && { free:true }) };
}

const isAnotherDay = (html, event) => jsonLd(html).some((n) => n["@type"] === "Event" && n.startDate
  && (event.start.slice(0, 10) < n.startDate.slice(0, 10) || event.start.slice(0, 10) > (n.endDate ?? n.startDate).slice(0, 10)));

export const SITES = [
  tribe("transformacioneducativa.es", "GEG Spain", null, { all:true }),
  tribe("ptsgranada.com", "PTS Granada", "AN", { city:"Granada", all:true }),
  tribe("sevillatechpark.es", "Sevilla TechPark", "AN", { city:"Sevilla", all:true }),
  tribe("agendaemprende.andaluciaemprende.es", "Andalucía Emprende", "AN"),
  tribe("camaramalaga.com", "Cámara de Málaga", "AN", { city:"Málaga" }),
  tribe("aragonedih.com", "Aragón EDIH", "AR", { all:true }),
  tribe("ceoearagon.es", "CEOE Aragón", "AR", { city:"Zaragoza" }),
  tribe("clustertic.net", "Clúster TIC Asturias", "AS", { all:true }),
  tribe("intechtenerife.es", "INtech Tenerife", "CN"),
  tribe("camaratenerife.com", "Cámara de Santa Cruz de Tenerife", "CN", { city:"Santa Cruz de Tenerife" }),
  tribe("museoelder.es", "Museo Elder", "CN", { city:"Las Palmas de Gran Canaria" }),
  tribe("pctcan.es", "PCTCAN", "CB", { city:"Santander", all:true }),
  tribe("cise.es", "CISE", "CB", { city:"Santander" }),
  tribe("camaradeceuta.es", "Cámara de Ceuta", "CE", { city:"Ceuta" }),
  tribe("ceeialbacete.com", "CEEI Albacete", "CM", { city:"Albacete" }),
  tribe("camaravalladolid.com", "Cámara de Valladolid", "CL", { city:"Valladolid" }),
  tribe("camaraleon.com", "Cámara de León", "CL", { city:"León" }),
  tribe("camarazamora.com", "Cámara de Zamora", "CL", { city:"Zamora" }),
  tribe("camaraburgos.com", "Cámara de Burgos", "CL", { city:"Burgos" }),
  tribe("camaradesegovia.es", "Cámara de Segovia", "CL", { city:"Segovia" }),
  tribe("cpiicyl.org", "Colegio de Ingeniería Informática de Castilla y León", "CL", { all:true }),
  tribe("cambragirona.cat", "Cambra de Girona", "CT", { city:"Girona" }),
  tribe("cambrareus.org", "Cambra de Reus", "CT", { city:"Reus" }),
  tribe("i2cat.net", "i2CAT", "CT", { city:"Barcelona", all:true }),
  tribe("pcb.ub.edu", "Parc Científic de Barcelona", "CT", { city:"Barcelona" }),
  tribe("fablabbcn.org", "Fab Lab Barcelona", "CT", { city:"Barcelona", all:true }),
  tribe("clusteraudiovisual.cat", "Clúster Audiovisual de Catalunya", "CT"),
  tribe("functionalprint.com", "Clúster FunctionalPrint", null, { all:true }),
  tribe("fundecyt-pctex.es", "Fundecyt-PCTEX", "EX"),
  tribe("fundaciobit.org", "Fundació Bit", "IB", { all:true }),
  tribe("turistec.org", "Turistec", "IB"),
  tribe("www.camaramurcia.es", "Cámara de Murcia", "MU", { city:"Murcia" }),
  tribe("telecos.zone", "Colegio Oficial de Ingenieros Técnicos de Telecomunicación", null, { all:true }),

  web("https://www.secpho.org/agenda/", "SECPHO", null, { is:/próximos eventos/i, card:'class="card-pre-info"', when:/<time>([\s\S]*?)<\/time>/,
    title:/<h4>\s*<a href="(?<href>[^"]+)"[^>]*>(?<name>[\s\S]*?)<\/a>/, keep:(title) => relevant(title.replace(/\bTech Meeting\b/i, "")), detail:secphoFacts }),
  web("https://agenda.accio.gencat.cat/", "ACCIÓ · Generalitat de Catalunya", "CT", { is:/colDates|agenda/i, card:'<li class="row">',
    when:/colDates">([\s\S]*?)<\/div>/, title:/href="(?<href>https:\/\/agenda\.accio\.gencat\.cat\/cercador\/-\/actes\/20[^"]+)" title="(?<name>[^"]*)"/,
    keep:(title, card) => /Innovació, tecnologia i R\+D|Startups i Emprenedoria/.test(card) && (relevant(title) || /\b(?:prototip|innovacio|startups)\b/.test(norm(title))),
    place:(card) => {
      const where = text(card, /ubicacio"[^>]*>([\s\S]*?)<\/div>/);
      if (/^en línia$/i.test(where)) return { online:true };
      return regionOf(where) === "CT" || municipality(where, "CT") ? { city:where } : /^format híbrid$/i.test(where) ? {} : null;
    } }),
  web("https://clusterdigital.cat/esdeveniments", "Clúster Digital de Catalunya", "CT", { is:/widget-event-list/, card:'<div class="card-block">',
    when:/class="[^"]*\bdate">([\s\S]*?)<\/p>/, title:/card-title"><a href="(?<href>[^"]+)">(?<name>[\s\S]*?)<\/a>/, keep:(title) => relevant(title) || /\bdigital\b/i.test(title),
    place:(card, title) => {
      const venue = text(card, /class="card-text venue">([\s\S]*?)<\/p>/), online = /\bonline\b|en línia/i.test(textOf(card));
      const city = venue.match(/\b08\d{3} ([^,(]+)/)?.[1].trim();
      return { online, city:online ? null : regionOf(city) || municipality(city, "CT") ? city : cityIn(venue),
        venue:online || /a determinar/i.test(venue) ? null : venue || null, registration:/per a membres/i.test(textOf(card)) ? "members_only" : null };
    } }),
  web("https://canodrom.barcelona/es/agenda", "Canòdrom", "CT", { is:/Properes activitats/, card:'<div class="col-12 views-row no-gutters">',
    title:/<h5><a href="(?<href>[^"]+)"[^>]*>(?<name>[\s\S]*?)<\/a>/, when:/(<time[\s\S]*?<\/time>)/,
    // Drupal counts pages from zero, and "(9-12a)" is an age. Some cards link to the editor's own screen.
    pages:6, page:(n) => n - 1, last:(html, today, n) => !html.includes(`?page=${n}`),
    keep:(title, card, url) => /Tecnologías abiertas|Cultura digital/.test(card) && !/\d+ ?- ?\d+ ?a(?:nys|ños)?\b/.test(title) && !url.pathname.startsWith("/admin/")
      && (relevant(title) || /\b(?:internet|code club|comfy|mobile social congress|infraestructura de comunicacion)\b/.test(norm(title))),
    place:() => ({ city:"Barcelona", venue:"Canòdrom" }),
    // A few cards link to a page that only members can open, or to the same workshop on another day.
    detail:(html, event) => html.includes('id="session_new_user"') || isAnotherDay(html, event) ? { url:"https://canodrom.barcelona/es/agenda" } : {} }),
  web("https://www.cein.es/agenda", "CEIN · Gobierno de Navarra", "NC", { is:/items-list/, card:'<li class="loop-event__item">',
    title:/<a href="(?<href>[^"]+)"[\s\S]*?event-title">(?<name>[\s\S]*?)<\/h3>/, when:/loop-event__meta">([\s\S]*?)<\/ul>/,
    // Three classes for fifteen startups that signed up before the first one: a course.
    keep:(title) => relevant(title) && !/^workshops startups ia\b/.test(norm(title)),
    place:(card) => {
      const where = text(card, /loop-event__meta">([\s\S]*?)<\/ul>/);
      return { online:REMOTE.test(norm(where)), city:cityIn(where), venue:/Hirugarrena/.test(where) ? "Hirugarrena, edificio El Sario" : null };
    } }),
  web("https://ticsalutsocial.cat/actualitat/?section=agenda", "Fundació TIC Salut i Social", "CT", { is:/id="agenda"/, card:/<li data-attr="topic_/,
    title:/<a href="(?<href>[^"]+\/event\/[^"]+)">[\s\S]*?<h2>(?<name>[\s\S]*?)<\/h2>/, when:/class="date">\s*<span>([\s\S]*?)<\/span>/,
    keep:(title) => !/\bbioregio\b/.test(norm(title)) && !OTHER.test(norm(title)),
    place:(card) => {
      const where = text(card, /class="date">([\s\S]*?)<\/h4>/).split(/\s+I\s+/).at(-1);
      // "c/ València, 333, Barcelona": the town comes last.
      const city = cityIn(where.split(",").at(-1)) ?? cityIn(where);
      return regionOf(city) ? { city, venue:where } : null;
    } }),
  web("https://www.tecnalia.com/agenda", "Tecnalia", "PV", { schema:true, is:/ld\+json/, places:[[/Miram[oó]n/, "San Sebastián"], [/Derio|Zamudio/, "Derio"]],
    link:(html, name) => {
      const entries = html.matchAll(/slug&quot;:\[0,&quot;([\w-]+)&quot;\],&quot;type&quot;:\[0,&quot;event&quot;\],&quot;title&quot;:\[0,&quot;(.*?)&quot;\]/g);
      const slug = [...entries].find(([, , title]) => textOf(title) === textOf(name))?.[1];
      return slug && `https://www.tecnalia.com/agenda/${slug}`;
    } }),
  web("https://valenciainnovationcapital.com/programacion/", "València Innovation Capital", "VC", { is:/agenda__date|agenda__info/, card:/(?=<a [^>]*href="https:\/\/valenciainnovationcapital\.com\/program\/)/,
    title:/href="(?<href>[^"]+)"[\s\S]*?<h2[^>]*>(?<name>[\s\S]*?)<\/h2>/, when:/agenda__date[\s\S]*?elementor-shortcode">([\s\S]*?)<\/div>/,
    detail:(html, event) => {
      const [, venue, address] = textOf(html).match(/📍 ([^,]{3,60}), (.{3,80}?460\d\d Val[eè]ncia)/) ?? [];
      const to = textOf(html).match(/hasta (\d\d:\d\d)/)?.[1];
      return venue ? { city:"Valencia", venue, address, end:to ? `${event.start.slice(0, 10)}T${to}` : null } : null;
    } }),
  web("https://air-institute.com/es/eventos", "AIR Institute", null, { is:/teaser-event/, card:'<div class="teaser-event-wrap">',
    title:/<a href="(?<href>[^"]+)"[\s\S]*?<h4>(?<name>[\s\S]*?)<\/h4>/, when:/<div class="date">([\s\S]*?<div class="year">[^<]*)/,
    detail:(html) => {
      const place = jsonLd(html).find((n) => n["@type"] === "Event")?.location;
      const address = typeof place?.address === "string" ? place.address : "", city = cityIn(address.split(",").at(-1)) ?? cityIn(address);
      return regionOf(city) ? { city, venue:textOf(place.name).split(",")[0], address, lat:place.geo?.latitude, lon:place.geo?.longitude } : null;
    } }),
  web("https://www.camarabilbao.com/events/", "Cámara de Bilbao", "PV", { schema:true, is:/ld\+json/,
    // The markup gives the Chamber's address for its webinars too.
    detail:(html) => /Modalidad:?\s*Online/i.test(textOf(html)) ? { online:true, city:null, venue:null } : {} }),
  web("https://idia.es/", "IDiA · Investigación, Desarrollo e Innovación en Aragón", "AR", { is:/sesiones-titulo|idiatalks/, card:'<article class="ficha">',
    title:/class="ficha__enlace" href="(?<href>[^"]+)">(?<name>[\s\S]*?)<\/a>/, when:/ficha__tema">([\s\S]*?)<\/p>/, keep:() => true,
    place:(card) => /Edificio Santa Cruz de Grupo San Valero/.test(textOf(card)) ? { city:"Zaragoza", venue:"Edificio Santa Cruz de Grupo San Valero" } : null }),
];

export async function crawl(http, now = new Date(), previous, sites = SITES) {
  const ask = http, today = dayOf(now.toISOString());
  const failed = [], seen = new Set();
  const read = await Promise.all(sites.map(async (site) => {
    try {
      const events = await site.read(ask, site, today);
      return events.map((event) => ({ source:"agendas", organizer:site.organizer, timezone:site.tz, fallback_type:site.type ?? "talk", trusted:true, ...spanish(event.title), ...event }));
    } catch (error) {
      failed.push(`${site.host} (${error.message})`);
      return [];
    }
  }));
  if (failed.length === sites.length) throw new Error(`agendas: ${failed[0]}`);
  const records = read.flat().filter((event) => !seen.has(event.source_id) && seen.add(event.source_id));
  return failed.length ? { records, warning:`agendas: ${failed.length} of ${sites.length} not read: ${failed.join(", ")}` } : records;
}
