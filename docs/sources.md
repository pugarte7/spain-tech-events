# Sources

The adapters in `lib/sources/` read public feeds and pages. X uses a separate optional
login. When several sources list the same event, their order in `lib/sources/index.mjs`
determines which one provides the primary link.

| Source | What it reads |
|---|---|
| Sarao | open JSON feed of in-person AI meetups (CC BY 4.0), placed in their own town and not in the capital that lists them |
| Luma | the [iCal subscription](https://help.luma.com/p/ical-syncing) of 149 public calendars of tech communities ([list](../data/luma-calendars.json)) and of any new one that the directory links. It has no prices, places left or sign-up state |
| Luma cities | the iCal subscriptions of its Madrid and Barcelona pages, filtered by title |
| Meetup groups | group pages from Community Builders (CC0), recurring groups and earlier listings |
| Meetup groups, more | the events pages of 206 active Spanish groups that the directory does not list, half of them each day |
| Bevy | Google Developer Groups, Atlassian, Salesforce, MuleSoft, Databricks, Adobe, Startup Grind and other vendor community sites, from their chapter lists, event sitemaps and event pages |
| Vendor agendas | [Open Community Groups](https://ocgroups.dev/) (CNCF and Linux Foundation), [AI Tinkerers](https://aitinkerers.org/), [Runroom](https://www.runroom.com/eventos) and [Itnig](https://itnig.net/events) |
| IEEE | meetings of the Spanish sections, chapters and student branches, from the public [vTools](https://events.vtools.ieee.org/) API |
| Gancio | tech events in nine open [Gancio](https://gancio.org/) agendas, hacklabs included |
| Exponential Fellowship | the day, time and city of each event on its events page |
| Saraos | the events page of every community that its home page or Community Builders' directory links |
| Eventbrite | core searches daily and additional cities and keywords on a four-day cycle, first pages before second pages. An event that its organiser also publishes is read from there instead |
| Organisers' own calendars | [Bitcanario](https://bitcanario.com/eventos/), [ULab](https://ulab.es/eventos/), [InnoDays madri+d](https://madrimasd.org/innodays-madrid), [Mallorca Minds](https://www.mallorcaminds.com/) and [SEOFOMO](https://hub.seofomo.co/events/) (Spain only) |
| Global Game Jam | [Spain jam directory](https://globalgamejam.org/jam-sites/2027?country=ES), then each local venue, date and sign-up page |
| Student competitions | [FIRST LEGO League](https://firstlegoleague.soy/), programming olympiads and [Ciberliga qualifying windows](https://web.guardiacivil.es/es/destacados/national-cyberleague/fase-clasificatoria/index.html) |
| Regional workshops | [Acelera pyme](https://www.acelerapyme.gob.es/agenda) |
| Regional agendas | tech events in the public calendars of 44 science parks, chambers of commerce, clusters and professional associations |
| Trade associations | [AFE](https://www.afe.es/), [Red Seguridad](https://www.redseguridad.com/agenda) and [ISMS Forum](https://ismsforum.com/eventos/) |
| Organisers | [ONE](https://one.gob.es/es/eventos), [DIM-EDU](https://peremarques.net/innovacioneventos.htm) and dated first-party conference pages |
| Universities | tech events in the public calendars of 38 [Symposium](https://symposium.events/) portals |
| Campus contests | [Eurobot Spain](https://www.eurobot.es/), [ASTI Challenge](https://astichallenge.com/), [AdaByron](https://ada-byron.es/) regionals, the Catalan, Granada and Cádiz programming olympiads, and gatherings announced by [CODDII](https://www.coddii.org/) and informatics faculties |
| Community calendars | [WordPress](https://api.wordpress.org/events/1.0/?country=ES), [Pica Pica HackLab](https://www.picahack.org/) and [CTFtime](https://ctftime.org/) |
| Reviewed announcements | [individually verified listings](../data/reviewed.json) retain their verification date, expire after their end date and correct the same event in any other source |
| TEDx | [TED's Spain directory](https://www.ted.com/tedx/events?q=Spain) and individual venue, access and ticket details |
| ONKLUB | scheduled Spanish hackathons from the organiser's public event pages |
| StartupJobs | events in Spain with dates, topics and entry prices when available |
| ConfWatch | [international conference feed](https://confs.rauljimenez.info/events.json) restricted to Spain, including speaker deadlines |
| Microsoft User Groups Spain | [public calendar](https://www.microsoftusergroups.es/calendar?lang=es) and links to the original announcements |
| Regional organisers | [ATANA](https://www.atana.org/), the [Extremadura programming olympiad](https://oiex.unex.es/) and the [COIT congress](https://www.coit.es/congreso-coit-murcia-2027) |
| eventos.wiki | OpenTechEvents feed (CC BY 4.0) |
| techconf | techconf.es OpenTechEvents feed (CC BY 4.0) |
| HackBarna Digest | curated Barcelona events from its iCalendar feed (CC BY 4.0) |
| Community Builders | OpenTechEvents feed of its own online meetups (CC0) |
| MLH | paginated season listings |
| Hackathon Hub | `llms-full.txt`, events in Spain |
| WordCamp Central | Spanish WordCamps and expected attendance from its public API |
| Conference sites | the home page of each active conference in Community Builders' directory and of a hand-kept list of university hackathons, read for its next date |
| Congresses | the own sites of 28 congresses that no directory lists, each read for its next date and place, and the [TechMeetups](https://techmeetups.com/) job fairs |
| Trade fair venues | the public calendars of [Fira de Barcelona](https://www.firabarcelona.com/), [BEC](https://bilbaoexhibitioncentre.com/evento/calendario-de-eventos/), [IFEMA](https://www.ifema.es/calendario/tecnologia) and [FYCMA](https://fycma.com/), kept when the title names technology |
| Research conferences | editions held in Spain from three open lists: [ccfddl](https://github.com/ccfddl/ccf-deadlines) (MIT), [venue-radar](https://github.com/gon-uri/venue-radar) (MIT) and [conference-radar](https://conference-radar.github.io/) |
| developers.events | its open list of developer conferences, with calls for papers (CC BY-NC 4.0) |
| confs.tech | its open data on GitHub (MIT), with calls for papers |
| dev.events | the Spain page (JSON-LD) |
| Telegram | public previews of community channels and announcements with a future event date |
| Telegram, more | five public channels that the directory does not list |
| X (Twitter) | public announcement posts read by an optional dedicated account using `scripts/x-fetch.py` |

To add a source, register a module in `lib/sources/index.mjs`. Its `crawl(http, now, previous)`
function returns records or an object containing `records` and a `warning` for partial reads.
Use `trusted: true` for curated listings such as TEDx or university hackathons. General
listings go through the technology filter in `api/_events.js`.

Sarao, HackBarna Digest, eventos.wiki and techconf.es publish under CC BY 4.0, and
developers.events under CC BY-NC 4.0, which does not allow commercial use. Each of their
events carries `credits` with the name and the link to show next to it, in the MCP, in
`/api/events` and on the website. The MIT notices of confs.tech, ccfddl and venue-radar are
in [data/NOTICES.md](../data/NOTICES.md).

## Reading other sites

Every request says `events-index-bot/1.0` and waits what each robots.txt asks for. A site
that answers 401, 403 or 405 is not asked again in that run, and after seven days of it
nobody asks until someone looks and writes the date in `lib/refusals.mjs`. That file also
lists the sites that are never read because their terms or their robots.txt forbid it.

`dev.events`, `globalgamejam.org` and `www.redseguridad.com` get one more try through the browser
(`lib/camoufox.mjs`) when they refuse the plain client: Camoufox, a
Firefox with a normal person's fingerprint, on when `ATS_CAMOUFOX` is 1. The
`.github/actions/camoufox` step installs it on the runner, opens it once and sets the
variable; where it does not open, the crawl reads as it does without it, and the host
keeps failing like any other. It changes the fingerprint, not the address, and solves
no captcha: a refusal stays one, never a sign the source closed. A host that needed
the browser once reads there from the first request for the rest of the run. No other
site opens it (`BROWSER_HOSTS` in `lib/http.mjs`).

To stop reading Eventbrite, Luma, TED, ISMS Forum or DIM-EDU, add its name to `OFF` in
`api/_reading.js`. Its events leave in the next refresh, except those that another source lists.
