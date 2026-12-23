import { test } from "node:test";
import assert from "node:assert/strict";
import { findEvents } from "../api/_discovery.js";
import { build, dedupe, normalize } from "../scripts/events.mjs";
import { pages } from "../lib/pages.mjs";
import { parse as meetup } from "../lib/sources/meetup.mjs";
import { crawl, searches } from "../lib/sources/eventbrite.mjs";
import { sites, detail } from "../lib/sources/ggj.mjs";
import { lego, olympiad, cyberLeague } from "../lib/sources/competitions.mjs";
import { cemit, cemitDetails, cyl, one, acelera } from "../lib/sources/publicprograms.mjs";
import { crawlPicahack, ctftime, wordpress, picahack } from "../lib/sources/chapters.mjs";
import { fairs, isms, regionalSecurity, security } from "../lib/sources/association.mjs";
import { structured, education } from "../lib/sources/organisers.mjs";

const today = "2026-12-21", now = new Date(today), url = "https://example.org/meetup";

test("a Meetup page excludes private and foreign groups and their events", () => {
  const state = {};
  for (const [i,row] of [{country:"es"}, {country:"es",isPrivate:true}, {country:"pt"}].entries()) {
    state["Group:" + i] = {...row,link:"https://www.meetup.com/group-" + i};
    state["Event:" + i] = {id:i,group:{__ref:"Group:" + i},title:"Cloud meetup",dateTime:"2027-01-30",eventUrl:url};
  }
  const html = '<script id="__NEXT_DATA__">' + JSON.stringify({props:{pageProps:{__APOLLO_STATE__:state}}}) + '</script>';
  assert.deepEqual(meetup(html).map(e => e.source_id),[0]);
  assert.throws(() => meetup("<html>login required</html>"));
});

test("general discovery keeps relevant events and filters social invitations with a tech group name", () => {
  const generic = { source:"meetup", url, start:"2027-01-11" };
  assert.equal(normalize({...generic,title:"Café en Madrid",organizer:"Agencias IA",description:"Ven a tomar café."}),null);
  assert.equal(normalize({...generic,title:"Soirée cinéma, j’ai raté l’avion"}),null);
  assert.equal(normalize({...generic,title:"CYBERIAN (TARDEO)"}),null);
  assert.ok(normalize({...generic,title:"Café en Madrid",description:"Taller práctico de Python",organizer:"Agencias IA"}));
});

test("Eventbrite covers its rotating searches in four days and retains first pages on throttling", async () => {
  const rotation = [0,1,2,3].map(day => searches(new Date(now.getTime() + day*86400000)));
  assert.ok(rotation.every(list => list.includes("spain/hackathon") && list.includes("spain--bilbao/tech")));
  assert.equal(new Set(rotation.flat()).size,39);
  const hits = [];
  const result = await crawl({text:async target => {
    hits.push(target);
    if (target.includes("page=2")) throw Object.assign(new Error("limited"),{status:429});
    return 'window.__SERVER_DATA__ = ' + JSON.stringify({search_data:{events:{pagination:{page_number:1,page_count:2},
      results:[{name:"AI summit",url:"https://www.eventbrite.es/e/test-123456789",primary_venue:{address:{country:"ES"}},
        start_date:"2027-03-05"}]}}}) + ';';
  }},now);
  assert.equal(hits.length,rotation[0].length + 1);
  assert.ok(hits.slice(0,-1).every(u => u.endsWith("page=1")));
  assert.equal(result.records.length,1);
  assert.match(result.warning,/limited/);
});

test("pagination stops at a repeated page and preserves the successful results", async () => {
  const result = await pages("demo",async () => ({events:[{source_id:"x"}],more:true}));
  assert.equal(result.records.length,1);
  assert.match(result.warning,/repeated page 2/);
});

test("Global Game Jam checks the country twice and reads the local site's dates", () => {
  const listing = '<option value="ES" selected>Spain</option><a href="/jam-sites/2027/site" rel="bookmark">GGJ27</a>';
  assert.equal(sites(listing,2027).events.length,1);
  assert.equal(sites(listing,2026).events.length,0);
  assert.throws(() => sites(listing.replace("ES","PT"),2027));
  const html = '<div class="field--name-field-address X"><p class="address"><span class="locality">Urduliz</span>' +
    '<span class="country">Spain</span></p></div><div class="field--name-field-event-time-start X">' +
    '<time datetime="2027-01-29T18:00Z"></time></div><div class="field--name-field-event-time-end X">' +
    '<time datetime="2027-01-31"></time></div>';
  assert.equal(detail(html.replace("Spain","France")),null);
  const e = normalize({...sites(listing,2027).events[0],...detail(html)});
  assert.deepEqual([e.city,e.start,e.end,e.type],["Urduliz","2027-01-29","2027-01-31","hackathon"]);
});

test("robotics tournaments keep separate anchors, discard unconfirmed or foreign dates and omit contacts", () => {
  const card = (name,id,date) => '<div class="elementor-accordion-item"><div id="elementor-tab-title-' + id +
    '"><a class="elementor-accordion-title">FLL ' + name + ' – 6 marzo</a></div>' + date +
    ' DIRECCIÓN DE CELEBRACIÓN: Aula Magna CONTACTO: personal@example.org</div>';
  const date = '6 de marzo de 2027';
  const page = card("Barcelona I",1,date) + card("Barcelona II",2,date) + card("Andorra",3,date) +
    card("Madrid",4,"pendiente") + card("Girona",5,"6 de marzo de 2026");
  const events = dedupe(lego(page,url,2027).map(normalize));
  assert.equal(events.length,2);
  assert.ok(events.every(e => e.type === "competition" && e.registration === "restricted" && e.venue === "Aula Magna"));
  assert.equal(JSON.stringify(events).includes("@"),false);
  assert.equal(findEvents({events},{query:"FLL",topic:"hardware"},{now}).total,2);
  const [contest] = olympiad("Madrid",url,"MD","viernes 5 y sábado 6 de febrero de 2027","Madrid",today);
  assert.deepEqual([contest.start,contest.end],["2027-02-05","2027-02-06"]);
});

test("school competition dates that share a calendar link stay separate and online", () => {
  const page = "octava edición (2027). El desarrollo de esta fase clasificatoria " +
    "<li><strong>Madrid</strong>, del 18 de enero al 3 de febrero.</li><li>Castilla La Mancha, del 18 al 29 de enero.</li>" +
    "<li>Extremadura, Canarias e Islas Baleares, del 11 al 22 de enero.</li><li>Ceuta, del 15 al 18 de marzo</li>";
  const events = dedupe(cyberLeague(page).map(normalize));
  assert.equal(events.length,4);
  assert.equal(findEvents({events},{open:"true"},{now}).total,0);
  assert.equal(findEvents({events},{region:"CE"},{now}).total,0);
  assert.equal(findEvents({events},{region:"Madrid",online:"true"},{now}).events[0].end,"2027-02-03");
  for (const region of ["CE","CM","EX","CN","IB"])
    assert.equal(findEvents({events},{region,online:"true"},{now}).total,1);
});

test("Galician course hours can span the new year and do not expose the teacher or attendees", () => {
  const html = '<div class="activity"><div class="activity-name"><a href="/es/formacion/formacion-presencial/123">Robótica educativa</a></div>' +
    '<span class="center">Sarreaus</span><span class="location">Ourense</span><div class="activity-modality">Presencial</div>' +
    '<span class="activity-date-day">23</span><span class="activity-date-month">Dic</span><span class="activity-date-year">26</span><span class="seats">8</span>';
  const [course] = cemit(html).events;
  assert.equal(course.city,"Sarreaus");
  const info = "23 Dic - 04 Ene Sarreaus Horario 09:15-10:30 Plazas totales 8 Plazas libres 0 Profesores Nonpublic Person";
  const detail = cemitDetails(course,info);
  assert.equal(detail.end,"2027-01-04T10:30:00");
  assert.equal(detail.spots_left,0);
  assert.equal(detail.registration,"full");
  assert.equal(JSON.stringify(detail).includes("Nonpublic"),false);
  assert.deepEqual(cemitDetails(course,info.replace("23 Dic","20 Dic")),{});
  assert.equal(cemit(html.replace("Robótica educativa","Introducción al correo")).events.length,0);
});

test("public calendars require dated tech sessions or a Spanish province", () => {
  const card = '<article class="card--course"><a href="/curso/python">Python</a>' +
    '<div class="field--name-field-reference-center">Miranda de Ebro (Burgos)</div><time datetime="2027-01-10"></time></article>';
  assert.equal(cyl(card).events[0].city,"Miranda de Ebro");
  assert.equal(cyl(card.replace("Python","Correo electrónico")).events.length,0);
  const startup = '<article class="node--type-event"><a href="/es/agenda/test"></a><h3 class="field--name-title">Startup Day</h3>' +
    '<div class="field--name-field-location-province">Zaragoza</div><div class="field--name-field-date test">14 febrero 2027</div></article>';
  assert.equal(one(startup.replace("Zaragoza","London"),today).events.length,0);
  const e = normalize(one(startup,today).events[0]);
  assert.deepEqual([e.city,e.region],[null,"AR"]);
  const session = '<article class="node--type-event"><a href="/novedades/evento/ia"></a><span class="field--name-title">Taller IA (Albacete)</span>' +
    '<div class="day">2</div><div class="month">Febrero</div><div class="year">2027</div></article>';
  assert.equal(acelera(session).events[0].start,"2027-02-02");
});

test("local chapters and specialist calendars require Spanish venues or hosts", () => {
  const wp = {title:"WordPress",url,type:"meetup",date:"2027-02-01 17:00:00", location:{country:"ES",location:"Tenerife"}};
  const items = wordpress({events:[wp,{...wp,location:{country:"PT",location:"Lisbon"}}]});
  assert.equal(items.length,1);
  assert.equal(items[0].timezone,"Atlantic/Canary");
  const ctf = {location:"Madrid, Spain",id:12,ctftime_url:url,onsite:true,start:"2027-01-25",title:"Race"};
  assert.equal(ctftime([ctf,{...ctf,location:"Bangkok, TH"}]).length,1);
  const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nSUMMARY:Charla\nLOCATION:Oviedo\nDTSTART:20270101T190000Z\nEND:VEVENT\nEND:VCALENDAR";
  assert.equal(picahack(ics).length,1);
  assert.equal(picahack(ics.replace("Oviedo","Paris")).length,0);
  const linked = month => picahack(ics.replace("LOCATION", `URL:https://www.picahack.org/talleres-${month}.html\nLOCATION`))[0].url;
  assert.equal(linked("enero-2027"), "https://www.picahack.org/talleres-enero-2027.html");
  assert.equal(linked("noviembre-2026"), "https://www.picahack.org/", "the programme of another month");
});

test("PicaHack: the programme corrects the venue of an older calendar", async () => {
  const ics = ["20261229", "20270112"].map((day, i) => `BEGIN:VEVENT\nUID:${i}\nSUMMARY:PicaCharla\nLOCATION:El Olivar (Oviedo - Asturias)\nDTSTART;TZID=Europe/Madrid:${day}T190000\nEND:VEVENT`).join("\n");
  const page = "https://www.picahack.org/ciclo-charlas-diciembre-2026-enero-2027.html";
  const pages = { "https://www.picahack.org/cal.ics":`BEGIN:VCALENDAR\n${ics}\nEND:VCALENDAR`,
    "https://www.picahack.org/":'<!-- <a href="/talleres-enero-2025.html"> --><a href="/jornada-abril-2022.html">x</a><a href="/ciclo-charlas-diciembre-2026-enero-2027.html">Ciclo</a>',
    [page]:"<ul><li><strong>Criptografía</strong>. Martes 29 de diciembre de 2026 a las siete (19:00 h) en el Hotel de Asociaciones (Calle Rosa María Menéndez López, número 48 - Oviedo - Asturias).</li></ul>" };
  const read = await crawlPicahack({ text:async url => pages[url] ?? assert.fail(url) }, now);
  assert.deepEqual(read.map(e => [e.venue, e.url]), [["Hotel de Asociaciones (Calle Rosa María Menéndez López, número 48 - Oviedo - Asturias)", page], ["El Olivar (Oviedo - Asturias)", "https://www.picahack.org/"]]);
  const partial = await crawlPicahack({ text:async url => { if (!url.endsWith(".ics")) throw new Error("down"); return pages[url]; } }, now);
  assert.deepEqual([partial.records.length, partial.warning], [2, "PicaHack programme: down"]);
});

test("organiser sites check place, cancellation, dates, subject and regional announcements", () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({name:"AI workshop",startDate:"2027-01-25T13:00:00+0000",
    location:{name:"Sala 1, Madrid"}}) + '</script>';
  assert.equal(structured(html,/AI/,"Madrid",/Madrid/).start,"2027-01-25");
  assert.equal(structured(html,/AI/,"Vigo",/Vigo/),null);
  assert.equal(structured(html.replace('"name":','"eventStatus":"EventCancelled","name":'),/AI/,"Madrid",/Madrid/),null);
  const dim = '<title>Encuentro DIM-EDU en Huelva (10 de febrero de 2027)</title>Robótica educativa';
  assert.equal(education(dim,url,today)[0].city,"Huelva");
  assert.equal(education(dim,url,"2027-03-03").length,0);
  const fair = '<a class="evento-item-link" href="evento/123"><span class="evento-item-titulo">ADDIT3D - Impresión 3D</span>' +
    '<span class="evento-item-ciudad">Bilbao</span><span class="evento-item-fecha">24/02/2027</span></a>';
  assert.equal(fairs(fair)[0].city,"Barakaldo");
  assert.equal(fairs(fair.replace("Impresión 3D","Turismo")).length,0);
  const agenda = "fechas previstas para 2027 <div><strong>12 de marzo:</strong> VI Foro Regional ISMS Forum Galicia</div>";
  const regional = normalize(regionalSecurity(agenda,url,2027)[0]);
  assert.deepEqual([regional.city,regional.region],[null,"GA"]);
  assert.throws(() => security("<html>No calendar</html>"));
});

test("ISMS Forum reads its yearly calendar and the page of the next forum once", async () => {
  const calendar = "https://ismsforum.com/noticias/presentamos-la-agenda-de-eventos-de-isms-forum-prevista-para-2027/";
  const card = (slug,title,date,place) => '<article class="x"><a href="https://ismsforum.com/eventos/' + slug + '/"><h3>' + title +
    "</h3></a><span>Fechas</span><span>" + date + "</span><span>Horarios</span><span>9:00 - 15:00</span><span>Lugar</span><span>" + place +
    "</span><a>Ver evento</a></article>";
  const site = {
    "https://ismsforum.com/": '<a href="' + calendar + '">Agenda</a>',
    "https://ismsforum.com/eventos/": '<section class="events-search">' +
      card("galicia","VIII Foro Regional de Ciberseguridad de ISMS Galicia","28 de enero de 2027","Auditorio de Abanca en A Coruña (Riego de Agua, 3).") +
      card("mexico","Foro de México","9 de junio de 2027","Torre Scotiabank, Ciudad de México") +
      card("madrid","Foro pasado","7 de mayo de 2026","Madrid, España"),
    [calendar]: "fechas previstas para 2027:<ul><li><strong>28 de enero:</strong> VIII Foro Regional ISMS Forum Galicia</li>" +
      "<li><strong>22 de abril:</strong> VI Foro Regional ISMS Forum Valencia</li><li><strong>11 de febrero:</strong> XIX Foro DPI</li></ul>",
  };
  const http = { text:async (address) => site[address] ?? assert.fail(address) };
  const events = await isms(http,new Date("2026-12-23"));
  assert.deepEqual(events.map(e => [e.source_id,e.start]),
    [["2027/Galicia","2027-01-28T09:00:00"],["2027/Valencia","2027-04-22"]]);
  assert.equal(normalize(events[0]).city,"A Coruña");
  site["https://ismsforum.com/"] = "";
  assert.match((await isms(http,new Date("2026-12-23"))).warning,/schedule link/);
});

test("reviewed listings keep the real verification day and expire normally", async () => {
  const e = {verified:today,title:"IA",source:"local",url,start:"2027-01-31"};
  const options = {directory:[],sources:{reviewed:{crawl:() => [e]}}};
  const a = await build({...options,now:new Date("2026-12-28")});
  assert.equal(a.events[0].last_seen,today);
  assert.equal(findEvents(a,{},{now:new Date("2026-12-28")}).events[0].source_stale,true);
  assert.equal((await build({...options,now:new Date("2027-02-01")})).count,0);
});
