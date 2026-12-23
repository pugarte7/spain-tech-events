# spain-tech-events

Spain Tech Events is an MCP server for finding tech events, communities and open
calls for speakers in Spain. Your agent can check registration details and take
you to the organiser's page. The server requires no account or API key.

Paste `https://spaintechevents.com/mcp` into your agent's chat and ask. Nobody has
to add a connector. Opened as a page, the link tells any agent how to use it, and
`/api/events?q=ia&lugar=madrid` gives a search as text to one that only opens pages.
An agent that takes MCP servers can add it over Streamable HTTP.
The [agent skill](skills/spain-tech-events/SKILL.md) covers Instinct, Claude Code,
Codex, Cursor, Hermes, Grok Build and Muse. Agents can discover it through
[`.well-known/skills/index.json`](https://spaintechevents.com/.well-known/skills/index.json)
or the `skill` link in the server's answer to a stream request. Clients with a CLI can use
the corresponding command.

    codex mcp add spain-tech-events --url https://spaintechevents.com/mcp
    claude mcp add --transport http spain-tech-events https://spaintechevents.com/mcp

Try asking “Find three hackathons in Spain and tell me how to sign up.”
See the [six tools](#tools) or [read the coverage report in Spanish](docs/cobertura-mcp-2026-12-21.md).

## Run locally

Use Node.js 22 or later. The web app, crawlers, MCP server and tests have no npm dependencies.

    npm test
    npm run coverage                                 # geographic gaps, recurring dates and feed health
    npm run dev                                      # build and serve the site and MCP on localhost
    npm run build                                    # static site in _site/public
    node scripts/mcp-stdio.mjs                       # stdio using the committed index
    npm run crawl -- --only msug,tedx                # sample in _site/api/v1/events.json
    npm run crawl -- --out data/events.json          # refresh the repository snapshot

The [connection page](http://127.0.0.1:4189/) always copies the public URL.
For local development the HTTP endpoint is `http://127.0.0.1:4189/mcp`.
Restart the preview after a refresh to clear the
server's in-memory cache. Change the port with `PORT`. To connect a local Codex client, run

    codex mcp add spain-tech-events-local --url http://127.0.0.1:4189/mcp

The connection page works without downloading the index. English is available at
`/en/` and older `?lang=en` links still work. When an agent shares a `web_url`, the page retrieves just that result
through MCP. Event summaries link to the publisher, registration and an iCalendar file.
The landing page hosts Fraunces and DM Sans locally under the OFL in `web/fonts/`.
The subtitle rotates through the agent logos, including [Muse from Meta](https://apps.apple.com/us/app/muse-from-meta/id6760173601).
Each build counts events separately from courses flagged with `training: true`.
Visitors can cycle through sample questions about upcoming events. Each example
expires when the event starts, or at local midnight for dates without a time.
Animations respect reduced motion settings. Loops stop when the illustration
leaves the viewport or the tab is hidden.
The [FAQ](https://spaintechevents.com/#faq) also works without JavaScript.
Hosted builds show the GitHub star count from ten stars onwards. Visible tabs
refresh it through the cached `/api/stars` endpoint.

`.github/workflows/daily.yml` crawls every morning and commits `data/events.json`. The same
workflow publishes that index and each push to `main` to AWS (`ops/aws`): the file at
`/api/v1/events.json` and the MCP server at `/mcp` (`api/mcp.js`).

## Index v3

Each event carries its title, type, topics, keywords, schedule and primary URL.
When published, the record includes venue, price, coordinates, registration status,
capacity, attendance totals and the organiser's public channels. The index omits
attendee lists. An event with several simultaneous venues can list multiple `cities`.

`events` links to `communities` by `community_id` where a public group can be matched.
The directory can include groups without a scheduled event. `source` names the listing,
`via` the crawler that found it, `also` the other URLs and `also_sources` the other feeds.
The source filter searches all three source fields. Bookmarks for merged listings can
also resolve through `also_ids` when their original links identify one occurrence.
Keep the primary publisher's link
when sharing the event. Use `register_url` for tickets and `cfp_url` for speaking proposals.

### What an event is about

`topics` has 24 names. The first twelve have not changed (`ai`, `data`, `web`, `mobile`,
`cloud`, `security`, `blockchain`, `product`, `startups`, `gamedev`, `languages`,
`hardware`) and the rest are `programming`, `devops`, `testing`, `design`, `networks`,
`opensource`, `robotics`, `quantum`, `industry`, `marketing`, `education` and
`diversity`. `keywords` holds the technologies, products, certificates and subjects that the
title or the text names. The language an event is held in is a field of its own.

An event stays when it is about digital technology or for the people who build it. It
leaves when technology is only the means, the venue or a word in the organiser's name.
When the title says nothing, the organiser, the venue, the description and the list it
comes from decide. In doubt it stays with `borderline: true` and comes after the others
in search results.

### What the text states

These fields appear only when the text of the event says so, and `evidence` keeps the
words each was read from: `level`, `duration_hours`, `signup_until`, `capacity`, `free`,
`price_min`, `streaming`, `food`, `certificate`, `requirements`, `min_age` and `max_age`.
`languages` comes with `language_basis`: `stated` when the event says it, `text` when it is
the language of its description.

When a listing gives no description, the daily crawl reads the event's own page once, up to
240 pages a day and 60 per site, within that site's robots.txt. `description_source: "page"`
marks a description read there. Eventbrite, Meetup and Luma pages are not read this way.

The file includes today's records. Search rechecks known end times against the current
instant. A missing end time keeps a listing through the local day. Date filters use
Europe/Madrid and include ongoing events. The site displays Canary Islands times for
Canarian venues. Price and sign-up status can be unknown. Confirm details at the source.

## Tools

| Tool | What it does |
|---|---|
| `find_events` | Filter by id, group, text, type, training, topic, language, level, city, radius, province, region, dates, price, size, registration, CFP or source |
| `find_communities` | Find groups by id, subject, city, radius, province, region, type, channel, format or presence of upcoming events |
| `event_registration` | Read Luma forms live and return sign-up instructions for other platforms |
| `report_registration` | How a sign-up went, with nothing about the person |
| `registration_guide` | The procedure and the notes an agent keeps for the person |
| `list_filters` | Available filters, live counts, source health and community coverage |

The agent signs the person up with its own browser, after they say yes. The server stores
nothing about them.

Each line shows the parameters for one `tools/call` request.

```jsonl
{"name":"find_events","arguments":{"type":"tedx","city":"Madrid"}}
{"name":"find_events","arguments":{"city":"Bilbao","radius_km":"20","series":"next","view":"summary"}}
{"name":"find_events","arguments":{"type":"competition","province":"Bizkaia","query":"robótica"}}
{"name":"find_communities","arguments":{"city":"Vigo","radius_km":"35"}}
{"name":"find_events","arguments":{"type":"hackathon","free":"true"}}
{"name":"find_events","arguments":{"training":"true","region":"Galicia"}}
{"name":"find_events","arguments":{"language":"en","level":"beginner","topic":"programming"}}
{"name":"find_events","arguments":{"cfp":"open","limit":"5"}}
{"name":"find_communities","arguments":{"topic":"cloud","has_events":"true"}}
```

Pass a returned group id as `community_id` to `find_events` to see its entire agenda.
Follow `next_offset` for more results. The default is 20 and the maximum is 50.
Use `match=all` to require every query term. `registration=open`
requires an explicit open status. `open=true` also includes unknown availability and leaves
out events whose stated sign-up day has passed.
`free=true` requires confirmed free entry. A budget filter alone keeps unknown prices.
The CFP filter accepts `open`, `upcoming` or `listed`. Open calls require a link and
a known future closing time and are ordered by deadline. A Sessionize reminder can
settle disagreements between feeds. Other unresolved deadlines stay unconfirmed.

Use `series=next` to see the first matching date for each recurring event after filters
and exclusions. The result includes `total_occurrences` before grouping, `total` after
grouping and up to three subsequent dates per series. By default every date is a result
of its own, except for courses. `series=all` returns the complete agenda. `view=summary` keeps dates, venues' towns, price, availability and
links compact. Retrieve full details with `id`. Student and team competitions can have
`registration=restricted`, which excludes them from `open=true`.

Courses and the sessions of public training centres carry `training: true`. They come
after the other events that match a search as well, or first when the query asks for
courses. A course given in several towns or editions is one result, with the rest counted
in `series`. `training.total` in the answer says how many of the results are courses, and
`training=true` or `training=false` keeps only one of the two groups. The index has both
figures in `counts`, and `list_filters` has them for the events still ahead.

The `province` and `radius_km` filters use physical locations only. A radius requires
`city`, either a municipality name or a five-digit INE municipality code. Distances
are approximate straight lines between municipal centroids. A multi-venue result
reports the nearest qualifying town. For an online event scoped to a region, use
`region` with `online=true`. Geographic counts omit events without a confirmed local
venue at the requested level. See the [municipality data and licence](data/municipalities.LICENSE).

## Sources

The adapters in `lib/sources/` read public feeds and pages. X uses a separate optional
login. When several sources list the same event, their order in `lib/sources/index.mjs`
determines which one provides the primary link.

| Source | What it reads |
|---|---|
| Sarao | open JSON feed of in-person AI meetups (CC BY 4.0) |
| Luma | the [iCal subscription](https://help.luma.com/p/ical-syncing) of 149 public calendars of tech communities ([list](data/luma-calendars.json)) and of any new one that the directory links. It has no prices, places left or sign-up state |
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
| Organisers' own calendars | [Bitcanario](https://bitcanario.com/eventos/), [ULab](https://ulab.es/eventos/), [InnoDays madri+d](https://madrimasd.org/innodays-madrid), [Mallorca Minds](https://www.mallorcaminds.com/), [SEOFOMO](https://hub.seofomo.co/events/) (Spain only) and [Day Consulting](https://dayconsulting.es/) (ISTQB courses) |
| Global Game Jam | [Spain jam directory](https://globalgamejam.org/jam-sites/2027?country=ES), then each local venue, date and sign-up page |
| Student competitions | [FIRST LEGO League](https://firstlegoleague.soy/), programming olympiads and [Ciberliga qualifying windows](https://web.guardiacivil.es/es/destacados/national-cyberleague/fase-clasificatoria/index.html) |
| Regional workshops | [CyL Digital](https://www.cyldigital.es/formacion), [CeMIT](https://cemit.xunta.gal/es/formacion/formacion-presencial) and [Acelera pyme](https://www.acelerapyme.gob.es/agenda) |
| Public training centres | dated courses of up to a month and talks at [CNTG](https://cntg.xunta.gal/es/actividades/programacion-actual), [Cibernàrium](https://cibernarium.barcelonactiva.cat/), [KZgunea](https://www.kzgunea.eus/), [SPRI](https://www.spri.eus/) and [PalmaActiva](https://palmaactiva.empleactiva.com/), without office software or self-paced courses |
| Regional agendas | tech events in the public calendars of 46 science parks, chambers of commerce, clusters and professional associations |
| Trade associations | [AFE](https://www.afe.es/), [Red Seguridad](https://www.redseguridad.com/agenda) and [ISMS Forum](https://ismsforum.com/eventos/) |
| Organisers | [ONE](https://one.gob.es/es/eventos), [DIM-EDU](https://peremarques.net/innovacioneventos.htm) and dated first-party conference pages |
| Universities | tech events in the public calendars of 38 [Symposium](https://symposium.events/) portals, and the computing courses of [UNED](https://extension.uned.es/) centres |
| Campus contests | [Eurobot Spain](https://www.eurobot.es/), [ASTI Challenge](https://astichallenge.com/), [AdaByron](https://ada-byron.es/) regionals, the Catalan, Granada and Cádiz programming olympiads, and gatherings announced by [CODDII](https://www.coddii.org/) and informatics faculties |
| Community calendars | [WordPress](https://api.wordpress.org/events/1.0/?country=ES), [Pica Pica HackLab](https://www.picahack.org/) and [CTFtime](https://ctftime.org/) |
| Reviewed announcements | [individually verified listings](data/reviewed.json) retain their verification date and expire after their end date |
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
in [data/NOTICES.md](data/NOTICES.md).

## Reading other sites

Every request says `events-index-bot/1.0` and waits what each robots.txt asks for. A site
that answers 401, 403 or 405 is not asked again in that run, and after seven days of it
nobody asks until someone looks and writes the date in `lib/refusals.mjs`. That file also
lists the sites that are never read because their terms or their robots.txt forbid it.

To stop reading Eventbrite, Luma, TED, ISMS Forum or DIM-EDU, add its name to `OFF` in
`api/_reading.js`. Its events leave in the next refresh, except those that another source lists.

## Operating the daily refresh

The workflow tests the project first and writes a per-source summary, including
the provinces with zero or one in-person listing. `npm run coverage` computes the
current totals from the local snapshot. Provincial totals may overlap because some
events have multiple venues. The directory
is fetched once per run. A denied or rate-limited endpoint stops further requests to that
endpoint. Public group pages can still work when Meetup's global search is unavailable.
Read counts precede filtering and the source totals precede deduplication.

A healthy source keeps missing future events for three days after the last sighting.
A partial read keeps them for seven. A failed source keeps previous upcoming records and
reports `stale`. An event read on a previous date can also have `source_stale` in search.
The daily job rejects empty or entirely failed refreshes. If at least 20 old events are
still upcoming, it also rejects an index with fewer than a quarter of that number.
The output is written atomically. With `--only`, the canonical `data/events.json`
keeps unselected feeds and marks them stale. Use a separate output file for experiments.

To enable X, log in once with a dedicated account using `python scripts/x-fetch.py --login`
and put the resulting `data/x-state.json` in the repo's `X_STORAGE_STATE` secret for the
daily run. When that secret is missing the X source is simply skipped.

## Shared with spanish-top-tech-companies

`api/_classify.js` (place names and the keyword vocabulary) and `api/_track.js` (PostHog
events) are copied from that repository. Change them there first. The protocol handling,
the analytics and the sign-up procedure in `api/mcp.js` follow its server.

Setting `POSTHOG_PROJECT_TOKEN` on the function enables analytics for MCP handshakes, tool
lists and tool calls. The events include filters and event ids. The local preview
disables analytics.
