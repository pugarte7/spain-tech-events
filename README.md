<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/header-ste-dark.png"><img alt="spain tech events" width="100%" src="docs/img/header-ste-light.png"></picture></p>

<p align="center">find tech events in spain and sign up with your agent.</p>

<p align="center"><a href="https://spaintechevents.com/">spaintechevents.com</a> &nbsp;·&nbsp; <a href="#tools">tools</a> &nbsp;·&nbsp; <a href="#sources">sources</a></p>

## connect

paste this link into your agent’s chat.

```text
https://spaintechevents.com/mcp
```

> when is málagajam 2027?

[málagajam](https://malagajam.com/) · málaga · 29–31 jan 2027

### from the terminal

```sh
codex mcp add spain-tech-events \
  --url https://spaintechevents.com/mcp
```

<details><summary>all four tools</summary>

| Tool | What it does |
|---|---|
| `find_events` | Filter by id, group, text, type, topic, city, radius, province, region, dates, price, size, registration, CFP or source |
| `find_communities` | Find groups by id, subject, city, radius, province, region, type, channel, format or presence of upcoming events |
| `event_registration` | How sign-up works for one event: state, price, whether it asks for an account and the link |
| `list_filters` | Available filters, live counts, source health and community coverage |

[examples and filters](#tools)

</details>

<details><summary>claude code and other clients</summary>

```sh
claude mcp add --transport http --scope user spain-tech-events https://spaintechevents.com/mcp
```

the [agent skill](skills/spain-tech-events/SKILL.md) lists the commands for other clients.
agents can find it in [the skills index](https://spaintechevents.com/.well-known/skills/index.json).

</details>

## how it works

search for events, communities and open calls for speakers. pick the events you want to attend.
your agent fills in each form, asks for missing details and waits for your approval before it sends anything.
the server needs no account or api key.

your agent can open the link without installing a connector. for example,
[`/api/events?q=ia&lugar=madrid`](https://spaintechevents.com/api/events?q=ia&lugar=madrid)
returns matches as text. after the search, your agent can offer to save the mcp server for later chats
(`api/_add.js`). the server uses streamable http.

<details><summary>how agents show events</summary>

The events come in the way each chat can show them:

- Chats that draw MCP Apps and have the server open `find_events` as cards.
- An agent with a tool that draws HTML in the conversation, such as Claude's `show_widget`,
  gets a plainer deck, whole and short enough to copy, even when it only has the link (`api/_short.js`).
  It loads nothing from outside. For a chat that shows the files its agent saves, as Antigravity does,
  `formato=html` gives the full deck as one file (`api/_drawn.js`).
- An agent that draws nothing but has a browser panel or a shell, such as Codex or Claude Code in a
  terminal, opens the same events as cards on the site, such as `/tarjetas/?q=ia&lugar=madrid`.
- Any other chat gets a short numbered text that starts with that link.

`api/_show.js` says in the answer what each of these is, and the agent uses what its own tools allow. `api/_events_app.html`
and the pieces in `api/_cards/` make the full deck: the view in the chat, the page and the file.
`combo.js` and `combo.css` hold the effect of each choice and nothing else, so
another one can take their place.

The person saves events with a swipe and presses "Apúntame a estos". The view sends the chat
only the ids. On the site the button copies an address, `/api/events?apuntar=ID,ID`, which any
agent can open to read what each sign-up asks. Nothing is submitted without an explicit yes.

</details>

[coverage report in spanish](docs/cobertura-mcp-2026-12-21.md)

## run locally

Use Node.js 22 or later. Run `npm ci` to install the crawler dependencies.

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
server's in-memory cache. Change the port with `PORT`, and use `HOST=0.0.0.0` to open it from a
phone on the same network. To connect a local Codex client, run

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

## index v3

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

`date_precision: "month"` marks an event whose organiser has announced the month and not the day.
Its `date`, `start` and `end` span the whole month, so date filters find it, and every text says
the month and that the day is to be confirmed. In `data/reviewed.json` it is `"month": "2027-03"`
in place of `start` and `end`. A listing of the same event with its day replaces it.

The file includes today's records. Search rechecks known end times against the current
instant. A missing end time keeps a listing through the local day. Date filters use
Europe/Madrid and include ongoing events. The site displays Canary Islands times for
Canarian venues. Price and sign-up status can be unknown. Confirm details at the source.

## tools

Every tool is read-only. Names, descriptions and results say what a tool does and never how the
agent should behave, since Claude's directory rejects a connector that does. The procedure to sign a
person up is in the [skill](skills/spain-tech-events/signing-up.md), and the questions of a Luma form,
read live, are at `/api/events?apuntar=ID`, and alone, with no procedure, at `/api/events?preguntas=ID`,
which `event_registration` links to. The [connector's documentation](docs/claude-connector.md) is
for the people who add it.

With the skill, the agent signs the person up in a browser, after they say yes. The server never sends a
sign-up and stores nothing about the person. The agent writes the answers from the person's
notes, their CV or profile and the event's description, open questions such as "why do you want
to come?" included. It asks once for what is missing and keeps the answer for the next form.
Consents, dietary needs, age, gender and ID numbers are the person's to answer, and an ID number
stays out of the notes unless they ask to keep it. In the person's own Chrome, with their
permission, it uses the sessions they have open. How far it gets depends on the site:

| Sign-up on | What the agent does | What is left to the person |
|---|---|---|
| Luma | Fills in the form, open questions included. With no browser, gives a link with the name and email already written | Say yes, and pay if there is a price |
| Google Forms and similar | Fills in the form, open questions included | Say yes |
| Eventbrite | Picks the ticket and stops at a CAPTCHA, which comes before the form | Solve the CAPTCHA, then say yes to the form |
| Meetup and other sites with accounts | Uses the session open in the person's Chrome | Say yes. Sign in, or create the account, only if no session is open |

Each line shows the parameters for one `tools/call` request.

```jsonl
{"name":"find_events","arguments":{"type":"tedx","city":"Madrid"}}
{"name":"find_events","arguments":{"city":"Bilbao","radius_km":"20","series":"next","view":"summary"}}
{"name":"find_events","arguments":{"type":"competition","province":"Bizkaia","query":"robótica"}}
{"name":"find_communities","arguments":{"city":"Vigo","radius_km":"35"}}
{"name":"find_events","arguments":{"type":"hackathon","free":"true"}}
{"name":"find_events","arguments":{"cfp":"open","limit":"5"}}
{"name":"find_communities","arguments":{"topic":"cloud","has_events":"true"}}
```

Pass a returned group id as `community_id` to `find_events` to see its entire agenda.
Follow `next_offset` for more results. The default is 20 and the maximum is 50.
Use `match=all` to require every query term. `registration=open`
requires an explicit open status. `open=true` also includes unknown availability.
`free=true` requires confirmed free entry. A budget filter alone keeps unknown prices.
The CFP filter accepts `open`, `upcoming` or `listed`. Open calls require a link and
a known future closing time and are ordered by deadline. A Sessionize reminder can
settle disagreements between feeds. Other unresolved deadlines stay unconfirmed.

Use `series=next` to see the first matching date for each recurring event after filters
and exclusions. The result includes `total_occurrences` before grouping, `total` after
grouping and up to three subsequent dates per series. The default `series=all` returns
the complete agenda. `view=summary` keeps dates, venues' towns, price, availability and
links compact. Retrieve full details with `id`. Student and team competitions can have
`registration=restricted`, which excludes them from `open=true`.

The `province` and `radius_km` filters use physical locations only. A radius requires
`city`, either a municipality name or a five-digit INE municipality code. Distances
are approximate straight lines between municipal centroids. A multi-venue result
reports the nearest qualifying town. For an online event scoped to a region, use
`region` with `online=true`. Geographic counts omit events without a confirmed local
venue at the requested level. See the [municipality data and licence](data/municipalities.LICENSE).

A place can be written with any of its names: Bilbo, Donosti, Gerona, Seville, BCN, Vizcaya,
Mallorca, Costa del Sol or "Bilbao, Spain", also inside `query`. A spelling mistake is corrected
only when no place has that name and one town is clearly meant. `understood` says what a name was
taken for. "Bilbao o Vitoria" finds the events of both. When a name could be several places, the
answer is an error with their names. For a known place with no events, `no_match.nearest` has the
closest towns that have some. `api/_places.js` reads the names for every search, from
`data/places.json`. To refresh them from Wikidata, run `node scripts/places.mjs`.

## sources

The adapters in `lib/sources/` read public feeds and pages. X uses a separate optional
login. When several sources list the same event, their order in `lib/sources/index.mjs`
determines which one provides the primary link.

| Source | What it reads |
|---|---|
| Sarao | open JSON feed of in-person AI meetups (CC BY 4.0), placed in their own town and not in the capital that lists them |
| Luma | tech searches around 55 cities, extra AI searches in the original ten, Madrid and Barcelona feeds and selected detail pages |
| Luma calendars | the whole calendar of each community the directory links on Luma |
| Luma cities | local listings without a technology tag, filtered by title or public calendar |
| Meetup | public GraphQL technology search around the same 55 cities when available |
| Meetup groups | group pages from Community Builders (CC0), recurring groups and earlier listings, independent of global search |
| Meetup cities | technology listings in 55 search areas and a rotating sample of up to 100 newly found public groups |
| Bevy | Google Developer Groups, CNCF, Atlassian, Salesforce, MuleSoft and other vendor community sites |
| Exponential Fellowship | its events page, each event resolved on Luma |
| Saraos | the events page of every community its home page links |
| Eventbrite | core searches daily and additional cities and keywords on a four-day cycle, first pages before second pages |
| Global Game Jam | [Spain jam directory](https://globalgamejam.org/jam-sites/2027?country=ES), then each local venue, date and sign-up page |
| Student competitions | [FIRST LEGO League](https://firstlegoleague.soy/), programming olympiads and [Ciberliga qualifying windows](https://web.guardiacivil.es/es/destacados/national-cyberleague/fase-clasificatoria/index.html) |
| Regional workshops | [CyL Digital](https://www.cyldigital.es/formacion), [CeMIT](https://cemit.xunta.gal/es/formacion/formacion-presencial) and [Acelera pyme](https://www.acelerapyme.gob.es/agenda) |
| Trade associations | [AFE](https://www.afe.es/), [Red Seguridad](https://www.redseguridad.com/agenda) and [ISMS Forum](https://www.ismsforum.es/) |
| Organisers | [ONE](https://one.gob.es/es/eventos), [DIM-EDU](https://peremarques.net/innovacioneventos.htm) and dated first-party conference pages |
| Community calendars | [WordPress](https://api.wordpress.org/events/1.0/?country=ES), [Pica Pica HackLab](https://www.picahack.org/) and [CTFtime](https://ctftime.org/) |
| Reviewed announcements | [individually verified listings](data/reviewed.json) retain their verification date, expire after their end date and correct the same event in any other source |
| TEDx | [TED's Spain directory](https://www.ted.com/tedx/events?q=Spain) and individual venue, access and ticket details |
| ONKLUB | scheduled Spanish hackathons from the organiser's public event pages |
| StartupJobs | events in Spain with dates, topics and entry prices when available |
| ConfWatch | [international conference feed](https://confs.rauljimenez.info/events.json) restricted to Spain, including speaker deadlines |
| Microsoft User Groups Spain | [public calendar](https://www.microsoftusergroups.es/calendar?lang=es) and links to the original announcements |
| Regional organisers | [ATANA](https://www.atana.org/), the [Extremadura programming olympiad](https://oiex.unex.es/) and the [COIT congress](https://www.coit.es/congreso-coit-murcia-2027) |
| eventos.wiki | OpenTechEvents feed (CC BY 4.0) |
| techconf | techconf.es OpenTechEvents feed (CC BY 4.0) |
| HackBarna Digest | curated Barcelona events from its iCalendar feed |
| Community Builders | OpenTechEvents feed of its own online meetups (CC0) |
| MLH | paginated season listings |
| Devpost | hackathon search, kept when the location names Spain |
| Hackathon Hub | `llms-full.txt`, events in Spain |
| WordCamp Central | Spanish WordCamps and expected attendance from its public API |
| Conference sites | the home page of each active conference in Community Builders' directory and of a hand-kept list of university hackathons, read for its next date |
| developers.events | its open list of developer conferences, with calls for papers |
| confs.tech | its open data on GitHub, with calls for papers |
| dev.events | the Spain page (JSON-LD) |
| Telegram | public previews of community channels and announcements with a future event date |
| X (Twitter) | public announcement posts read by an optional dedicated account using `scripts/x-fetch.py` |

To add a source, register a module in `lib/sources/index.mjs`. Its `crawl(http, now, previous)`
function returns records or an object containing `records` and a `warning` for partial reads.
Use `trusted: true` for curated listings such as TEDx or university hackathons. General
listings go through the technology filter in `api/_events.js`.

Sarao, eventos.wiki and techconf.es publish under CC BY 4.0. The MCP asks agents to cite
the publisher and its event page.

## operating the daily refresh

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

A host that still refuses the plain client after the retries (403, 405, 429, 503, a
challenge) gets one more try through the browser (`lib/camoufox.mjs`): Camoufox, a
Firefox with a normal person's fingerprint, on when `ATS_CAMOUFOX` is 1. The
`.github/actions/camoufox` step installs it on the runner, opens it once and sets the
variable; where it does not open, the crawl reads as it does without it, and the host
keeps failing like any other. It changes the fingerprint, not the address, and solves
no captcha: a refusal stays one, never a sign the source closed. A host that needed
the browser once reads there from the first request for the rest of the run.

To enable X, log in once with a dedicated account using `python scripts/x-fetch.py --login`
and put the resulting `data/x-state.json` in the repo's `X_STORAGE_STATE` secret for the
daily run. When that secret is missing the X source is simply skipped.

## analytics

Setting `POSTHOG_PROJECT_TOKEN` on the function enables analytics for MCP handshakes, tool
lists and tool calls. The events include filters and event ids. The local preview
disables analytics.

People are counted with a code that lasts four weeks (`api/_callers.js`), never with an
address. `docs/mcp-users.sql` is the PostHog query that counts them.
