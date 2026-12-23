// Centro de Novas Tecnoloxías de Galicia, the Xunta's IT training centre in
// Santiago. One page holds the whole academic year: courses and one-day talks.
// Its legal notice allows reuse as long as the source is named.
import { dayOf, norm } from "../classify.mjs";
import { textOf } from "../html.mjs";
import { enrich } from "../pages.mjs";
import { polite } from "../polite.mjs";

const PROGRAMME = "https://cntg.xunta.gal/es/actividades/programacion-actual";
// Bookkeeping in SAP, branding and general management share the programme.
const OTHER = /\b(?:marketing|contabilidad|marca profesional|marca personal|hcmbok)\b|^gestion de riesgos$/;

export function programme(html, today) {
  const events = [];
  let tables = 0;
  for (const [kind, block] of [["course", html.split("bloque-actividades cursos")[1]], ["talk", html.split("bloque-actividades jornadas")[1]]]) {
    const table = block?.match(/<table>[\s\S]*?<\/table>/)?.[0];
    if (!table) continue;
    tables++;
    let subject = "";
    for (const [, row] of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      // The subject spans the rows of its group.
      const group = row.match(/<td rowspan="\d+">([\s\S]*?)<\/td>/);
      if (group) subject = textOf(group[1]);
      const cells = [...row.replace(group?.[0] ?? "", "").matchAll(/<td>([\s\S]*?)<\/td>/g)].map(([, cell]) => cell);
      const [date, second, name] = cells, mode = textOf(cells[kind === "course" ? 4 : 3]);
      const url = name?.match(/href="(https:\/\/cntg\.xunta\.gal\/es\/[^"]+)"/)?.[1], title = textOf(name);
      const [, d, m, y] = textOf(date).match(/^(\d\d)\/(\d\d)\/(20\d\d)$/) ?? [];
      if (!url || !y || !title || OTHER.test(norm(title))) continue;
      const day = `${y}-${m}-${d}`, room = /Presencial/i.test(mode);
      // Self-paced courses have no session to attend.
      if (day < today || !(room || /Virtual/i.test(mode))) continue;
      const [, ed, em, ey] = kind === "course" ? textOf(second).match(/^(\d\d)\/(\d\d)\/(20\d\d)$/) ?? [] : [];
      const time = kind === "talk" ? textOf(second).match(/^\d\d:\d\d$/)?.[0] : null;
      events.push({ source:"cntg", source_id:`${url.split("/").pop()}:${day}`, title, url, start:time ? `${day}T${time}` : day, end:ey ? `${ey}-${em}-${ed}` : null,
        online:!room, city:room ? "Santiago de Compostela" : null, region_hint:"GA", ...(room && { venue:"Centro de Novas Tecnoloxías de Galicia", address:"Rúa Airas Nunes, s/n" }),
        organizer:"CNTG · Xunta de Galicia", keywords:subject === "Otras" ? null : subject, capacity:kind === "course" ? Number(textOf(cells[6])) || null : null,
        free:true, fallback_type:kind === "course" ? "workshop" : "talk", trusted:true });
    }
  }
  if (!tables) throw new Error("Missing CNTG calendar");
  return events;
}

/** Whether a course page still takes applications: "Fecha fin inscripción 10/12/2026". */
export function applications(html, today) {
  const text = textOf(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ""));
  const day = (edge) => text.match(new RegExp(`Fecha ${edge} inscripción (\\d\\d)/(\\d\\d)/(20\\d\\d)`))?.slice(1).reverse().join("-");
  const from = day("inicio"), until = day("fin");
  if (!until) throw new Error("no application dates");
  return until < today ? "closed" : from > today ? "not_open_yet" : "open";
}

export async function crawl(http, now = new Date()) {
  const ask = polite(http), today = dayOf(now.toISOString()), events = programme(await ask.text(PROGRAMME), today);
  // Applications close up to six weeks before a course starts, and the programme does not say so.
  const soon = dayOf(new Date(now.getTime() + 45 * 864e5).toISOString());
  const near = events.filter((event) => event.fallback_type === "workshop" && event.start <= soon);
  const { warning } = await enrich(near, async (event) => { event.registration = applications(await ask.text(event.url), today); });
  return warning ? { records:events, warning:`cntg: ${warning}` } : events;
}
