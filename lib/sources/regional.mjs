// Direct organiser announcements outside the large platform calendars.
// Each listing must still have a date on the public organiser page.
import { cityIn, dayOf, regionOf } from "../classify.mjs";
import { collect, inSpain } from "../coverage.mjs";
import { nextEdition } from "./confsites.mjs";

const text = (html) => String(html ?? "").replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>/gi, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ATANA publishes a WordPress Events Calendar. An event title can name the
// year being honoured even when the ceremony takes place the following year.
export function atana(feed) {
  if (!Array.isArray(feed?.events)) throw new Error("Missing ATANA calendar");
  return feed.events.flatMap((e) => {
    if (e.status !== "publish" || !e.url || !e.start_date || /cancelad[ao]|aplazad[ao]/i.test(e.title)) return [];
    if (e.venue?.country && !inSpain(e.venue.country)) return [];
    const city = e.venue?.city || cityIn(text(e.description));
    if (!regionOf(city)) return [];
    const date = (d) => e.all_day ? d?.slice(0, 10) : d?.replace(" ", "T");
    const form = e.description?.match(/href="(https:\/\/atana\.gestaplus\.es\/evento\/[\w-]+)"/i)?.[1];
    return [{ source:"regional", source_id:e.url, title:text(e.title), organizer:"ATANA", url:e.url, register_url:form,
      city, venue:e.venue?.venue, address:e.venue?.address, start:date(e.start_date), end:date(e.end_date),
      timezone:e.timezone, trusted:true, fallback_type:"networking", keywords:"tecnología transformación digital" }];
  });
}

export function olympiad(html, today) {
  const url = "https://oiex.unex.es/";
  // Use only the sentence announcing the competition. The page also lists
  // training courses, deadlines and links to previous editions.
  const sentence = text(html).match(/Olimpiada Informática de Extremadura que se celebrará [^.]{1,200}/i)?.[0];
  if (!sentence) throw new Error("Missing OIEx announcement");
  const dates = nextEdition(sentence, today);
  if (!dates) return [];
  const cities = ["Cáceres","Mérida"].filter((c) => sentence.includes(c));
  if (!cities.length) return [];
  return [{ source:"regional", source_id:url + dates[0].slice(0, 4), title:"Olimpiada Informática de Extremadura",
    organizer:"Universidad de Extremadura", url, register_url:url + "?page_id=17", start:dates[0],
    ...(cities.length === 1 ? {city:cities[0]} : {cities}), region_hint:"EX", trusted:true, registration:"restricted",
    description:"Competición de programación para estudiantes. Consulta los requisitos de participación y el plazo de inscripción en la web de la organización." }];
}

const congress = "https://www.coit.es/congreso-coit-murcia-2027";
export function coit(html, today) {
  const heading = text(html).slice(0,600);
  const dates = nextEdition(heading.replace(/(\d{1,2} y \d{1,2} de \w+) \(Murcia\)/i, "$1 2027"), today);
  if (!dates || !heading.includes("Congreso COIT Murcia 2027") || !html.includes('data-date="' + dates[0] + "T")) return [];
  return [{ source:"regional", source_id:congress, url:congress,
    title:"VI Congreso Nacional de Telecomunicaciones", organizer:"Colegio Oficial de Ingenieros de Telecomunicación",
    city:"Murcia", start:dates[0], end:dates[1], trusted:true,
    register_url:html.includes('id="inscripcion"') ? congress + "#inscripcion" : null,
    keywords:"conectividad ciberseguridad datos IA" }];
}

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const feeds = [
    async () => atana(await http.json("https://www.atana.org/wp-json/tribe/events/v1/events?start_date=" + today + "&per_page=50")),
    async () => olympiad(await http.text("https://oiex.unex.es/"), today),
  ];
  if (today <= "2027-03-11") feeds.push(async () => coit(await http.text(congress), today));
  return collect("regional", feeds, async (read, add) => add(await read()), { separateHosts:true });
}
