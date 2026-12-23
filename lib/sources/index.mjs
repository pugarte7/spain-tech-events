// The order is the precedence when two sources list the same event: the place
// people register first, directories last. Sarao leads because its licence
// asks for its page to be the event's first link; it carries the sign-up link too.
import * as luma from "./luma.mjs";
import * as meetup from "./meetup.mjs";
import * as communities from "./communities.mjs";
import * as meetupCities from "./meetupcities.mjs";
import * as ggj from "./ggj.mjs";
import { agenda, acelera, galicia, cyl, one } from "./publicprograms.mjs";
import * as afe from "./association.mjs";
import { wordpress, picahack, ctftime } from "./chapters.mjs";
import { first, rounds, qualifiers } from "./competitions.mjs";
import * as organisers from "./organisers.mjs";
import * as campus from "./campus.mjs";
import * as symposium from "./symposium.mjs";
import * as uned from "./uned.mjs";
import * as agendas from "./agendas.mjs";
import * as cntg from "./cntg.mjs";
import * as skills from "./skills.mjs";
import * as bevy from "./bevypages.mjs";
import * as brands from "./brandagendas.mjs";
import * as gancio from "./gancio.mjs";
import * as ieee from "./vtools.mjs";
import * as lumaExtra from "./lumaextra.mjs";
import * as meetupExtra from "./meetupextra.mjs";
import * as telegramExtra from "./telegramextra.mjs";
import * as eventbrite from "./eventbrite.mjs";
import * as tedx from "./tedx.mjs";
import * as onklub from "./onklub.mjs";
import * as startupjobs from "./startupjobs.mjs";
import * as ms from "./msug.mjs";
import * as regional from "./regional.mjs";
import * as mlh from "./mlh.mjs";
import * as devpost from "./devpost.mjs";
import * as developersevents from "./developersevents.mjs";
import * as confstech from "./confstech.mjs";
import * as devevents from "./devevents.mjs";
import * as exponential from "./exponential.mjs";
import * as hackathonhub from "./hackathonhub.mjs";
import * as hackbarna from "./hackbarna.mjs";
import * as sarao from "./sarao.mjs";
import * as saraos from "./saraos.mjs";
import * as confsites from "./confsites.mjs";
import * as congresses from "./congresses.mjs";
import * as venues from "./venues.mjs";
import * as research from "./research.mjs";
import * as lumacalendars from "./lumacalendars.mjs";
import * as wordcamp from "./wordcamp.mjs";
import * as telegram from "./telegram.mjs";
import * as x from "./x.mjs";
import { feed } from "./ote.mjs";
import { withoutLongCourses } from "../coverage.mjs";
import reviewed from "../../data/reviewed.json" with { type: "json" };

const events = (source) => ({ crawl:async (...args) => withoutLongCourses(await source.crawl(...args)) });

export const SOURCES = {
  sarao, luma, "luma-calendars": lumacalendars, "luma-cities": { crawl:luma.nearby }, "luma-extra":lumaExtra,
  meetup, "meetup-groups": communities, "meetup-cities":meetupCities, "meetup-extra":meetupExtra, bevy, exponential, saraos, eventbrite, globalgamejam:ggj,
  aitinkerers:{crawl:brands.tinkerersCrawl}, globalai:{crawl:brands.globalaiCrawl}, ocgroups:{crawl:brands.ocgCrawl},
  odoo:{crawl:brands.odoo}, runroom:{crawl:brands.runroomCrawl}, itnig:{crawl:brands.itnigCrawl}, ieee, gancio,
  tedx, onklub, regional, organisers, campus, symposium, uned, dimedu:{crawl:organisers.dim},
  firstlegoleague:{crawl:first}, olimpiadas:{crawl:rounds}, ciberliga:{crawl:qualifiers},
  acelerapyme:agenda("https://www.acelerapyme.gob.es/agenda", acelera),
  cyldigital:agenda("https://www.cyldigital.es/formacion", cyl, 40),
  cemit:{ crawl:galicia }, agendas:events(agendas), cntg:events(cntg),
  cibernarium:events(skills.cibernarium), spri:events(skills.spri), kzgunea:events(skills.kzgunea), palmaactiva:events(skills.palma),
  "eventos.wiki": feed("eventos.wiki", "https://eventos.wiki/events.json"),
  techconf: feed("techconf", "https://techconf.es/events.json"),
  confwatch: feed("confwatch", "https://confs.rauljimenez.info/events.json"),
  hackbarna,
  communitybuilders: feed("communitybuilders", "https://communitybuilders.dev/events/feed.json", false),
  mlh, devpost, hackathonhub, wordcamp, "developers.events": developersevents, "confs.tech": confstech, "dev.events": devevents,
  wordpress:{ crawl:async http => wordpress(await http.json("https://api.wordpress.org/events/1.0/?country=ES&number=100")) },
  ctftime:{ crawl:async http => ctftime(await http.json("https://ctftime.org/api/v1/events/?limit=1000")) },
  picahack:{ crawl:async http => picahack(await http.text("https://www.picahack.org/cal.ics")) },
  "conference-sites": confsites, congresses, venues, research, startupjobs, telegram, "telegram-extra":telegramExtra, x, msug: ms,
  one:agenda("https://one.gob.es/es/eventos", one), afe,
  redseguridad:{ crawl:async http => afe.security(await http.text("https://www.redseguridad.com/agenda")) },
  ismsforum:{ crawl:afe.isms },
  // Manually checked announcements retain their actual verification date.
  reviewed:{ crawl:() => reviewed.map(event => ({...event, trusted:true})) },
};
