// Announcements outside the big directories. Each site must still confirm
// the dates, location and identity of its own edition on every refresh.
import { cityIn, dayOf, norm } from "../classify.mjs";
import { collect } from "../coverage.mjs";
import { jsonLd } from "../http.mjs";
import { textOf } from "../html.mjs";
import { nextEdition } from "./confsites.mjs";

export function structured(html, name, city, place) {
  const item = jsonLd(html).find(e => name.test(e.name) && e.startDate && !/cancel|postpon/i.test(e.eventStatus));
  if (!item || !place.test(JSON.stringify(item.location) ?? "")) return null;
  // Some pages encode a wall time with +0000 even when showing Madrid
  // local time. Publish only the day when the offset is unreliable.
  const date = value => value?.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+0[12]:00$/)?.[0] ?? value?.slice(0,10);
  return { title:textOf(item.name), city, venue:item.location?.name, start:date(item.startDate), end:date(item.endDate) };
}

function announced(html, today, pattern, title, city, venue) {
  const text = textOf(html).match(pattern)?.[0];
  const dates = text && nextEdition(text.replace(/\bFeb\b/i,"febrero"), today);
  return dates && { title, city, venue, start:dates[0], end:dates[1] };
}

export async function crawl(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const year = Number(today.slice(0,4)), winter = today.slice(5,7) > "04" ? year + 1 : year;
  const pages = [
    ["https://idia.es/ciberidia/" + winter, "ciberseguridad", h => structured(h,/^CiberIDiA\b/i,"Zaragoza",/Zaragoza/)],
    ["https://www.deloitte.com/es/es/events/cybericon.html", "ciberseguridad", h => structured(h,/Deloitte Cyber ICON/i,"Madrid",/Madrid/)],
    ["https://www.4yfn.com/", "startups mobile", h => structured(h,/^4YFN\b/,"L'Hospitalet de Llobregat",/Hospitalet de Llobregat/)],
    ["https://event.idc.com/event/it-security-summit-madrid/", "ciberseguridad", h => announced(h,today,
      /IDC IT Security Summit \d+ \w+ 20\d\d \| Hotel Mandarín Oriental Ritz Madrid/i,
      "IDC IT Security Summit", "Madrid", "Hotel Mandarín Oriental Ritz")],
    ["https://cybersecurityforum.es/", "ciberseguridad", h => announced(h,today,
      /Cyber S\s*ecurity Forum \d+ ?[-–] ?\d+ \w+ 20\d\d \| Tarragona/i, "Cyber Security Forum", "Tarragona")],
    ["https://www.asturiasinvestorsday.es/main.html", "startups", h => announced(h,today,
      /\d+ de \w+ de 20\d\d Pabellón de Exposiciones de La Magdalena, Avilés/i,
      "Asturias Investor's Day", "Avilés", "Pabellón de Exposiciones de La Magdalena")],
    ["https://congresos.aeipro.com/cidip-" + (today.slice(5,7) > "08" ? year + 1 : year) + "/call-for-papers/",
      "TIC software engineering", h => {
        const page = textOf(h);
        const event = announced(h,today,/Lugo · Galicia · Spain \d+[-–]\d+ \w+ 20\d\d/i,
          "CIDIP · Congreso Internacional de Dirección e Ingeniería de Proyectos", "Lugo");
        if (!event) return null;
        const deadline = page.match(/Submission Deadline: (\d+ \w+ 20\d\d)/i)?.[1];
        const date = deadline && nextEdition(deadline,event.start.slice(0,4) + "-01-01")?.[0];
        return {...event, cfp_end:date && date <= event.start ? date : null, cfp:true,
          description:"Congreso de ingeniería y gestión de proyectos con un área de TIC e ingeniería del software."};
      }],
    ["https://educacion.castillalamancha.es/congresos/congreso-de-digitalizacion-educativa-de-castilla-la-mancha-" + winter,
      "educación IA robótica", h => announced(h,today, /Campus de Ciudad Real UCLM.{1,60}?Día \d+ \w+ 20\d\d/i,
        "Congreso de Digitalización Educativa de Castilla-La Mancha", "Ciudad Real", "UCLM · Campus de Ciudad Real")],
    ["https://ceutatechsummit.es/", "startups", h => {
      // The programme can still refer to the previous year's summit.
      const headline = textOf(h).match(/(20\d\d) [IVX]+ CEUTA TECH SUMMIT (\d+ Y \d+ DE \w+) .{1,100}? CEUTA/i);
      if (!headline) return null;
      const dates = nextEdition(headline[2] + " " + headline[1], today);
      return dates && { title:"Ceuta Tech Summit", city:"Ceuta", start:dates[0], end:dates[1] };
    }],
  ];
  return collect("organisers", pages, async ([url, keywords, parse], add) => {
    const event = parse(await http.text(url));
    if (!event || !event.start || (event.end || event.start).slice(0,10) < today) return add([]);
    add([{...event, source:"organisers", source_id:url + "/" + event.start.slice(0,4), keywords, url, cfp_url:event.cfp ? url : null,
      trusted:true, fallback_type:"conference"}]);
  }, { separateHosts:true, allowGone:true });
}

export function education(html,url,today) {
  const title = textOf(html.match(/<title[^>]*>(.*?)<\/title>/s)?.[1]).replace(/ - DIM-EDU$/,"");
  const dates = nextEdition(title,today);
  const city = cityIn(title.split(" (")[0]);
  if (!city || !dates || !/DIM-EDU/i.test(title) || !/\brobotica educativa\b/.test(norm(textOf(html)))) return [];
  return [{ source:"dimedu", source_id:url, title:title.split(" (")[0], city, url, start:dates[0],
    organizer:"DIM-EDU", keywords:"robótica educativa TIC STEAM", fallback_type:"conference", trusted:true }];
}

export async function dim(http, now = new Date()) {
  const today = dayOf(now.toISOString());
  const links = (await http.text("https://peremarques.net/innovacioneventos.htm"))
    .match(/https:\/\/dimglobal\.ning\.com\/profiles\/blogs\/jornada[a-z-]+\d\d\b/g) ?? [];
  if (!links.length) throw new Error("Missing DIM-EDU calendar");
  const editions = [...new Set(links)].filter(url => Number("20" + url.slice(-2)) >= Number(today.slice(0,4))).slice(0,30);
  if (!editions.length) return [];
  return collect("dimedu", editions, async (url,add) => add(education(await http.text(url),url,today)), {allowGone:true});
}
