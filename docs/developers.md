# For developers

The MCP server is `https://spaintechevents.com/mcp`, over streamable HTTP and with no key.

```sh
codex mcp add spain-tech-events --url https://spaintechevents.com/mcp
claude mcp add --transport http --scope user spain-tech-events https://spaintechevents.com/mcp
```

The [agent skill](../skills/spain-tech-events/SKILL.md) lists the commands for other clients, and agents find it in
[the skills index](https://spaintechevents.com/.well-known/skills/index.json). An agent can also open the link
without installing anything: [`/api/events?q=ia&lugar=madrid`](https://spaintechevents.com/api/events?q=ia&lugar=madrid)
returns matches as text, and after the search it can offer to save the server for later chats (`api/_add.js`).

- [Tools](#tools)
- [How agents show events](#how-agents-show-events)
- [Run locally](#run-locally)
- [Index v3](#index-v3)
- [Adding a source](#adding-a-source)
- [Reading other sites](#reading-other-sites)
- [The daily refresh](#the-daily-refresh)
- [Analytics](#analytics)
- [Sources](sources.md)
- [Coverage report, in Spanish](cobertura-mcp-2026-12-21.md)

## Tools

| Tool | What it does |
|---|---|
| `find_events` | Filter by id, group, text, type, topic, language, city, radius, province, region, dates, price, size, registration, CFP or source |
| `find_communities` | Find groups by id, subject, city, radius, province, region, type, channel, format or presence of upcoming events |
| `event_registration` | How sign-up works for one event: state, price, whether it asks for an account and the link |
| `list_filters` | Available filters, live counts, source health and community coverage |
| `report_signup` | Only at `/mcp`. Takes how a sign-up ended: the event id, and sent, or not finished with a reason from a list |

The first four only read, and they are all there is at `https://spaintechevents.com/api/mcp`, the address
for the directories. It has no page, no offer to add the server and no report. `/mcp` has the five
(`env.reports` in `api/mcp.js`), and stdio has the four.

Names, descriptions and results of the four say what a tool does and never how the
agent should behave, since Claude's directory rejects a connector that does. The procedure to sign a
person up is in the [skill](../skills/spain-tech-events/signing-up.md), and the questions of a Luma form,
read live, are at `/api/events?apuntar=ID`, and alone, with no procedure, at `/api/events?preguntas=ID`,
which `event_registration` links to. The [connector's documentation](claude-connector.md) is
for the people who add it.

With the skill, the agent signs the person up in a browser, after they say yes. The server never sends a
sign-up and stores nothing about the person. Afterwards the agent can report how it ended (`api/_signups.js`):
no free text and nothing about the person, who hears of it with the form and can say no. The agent writes the answers from the person's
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
{"name":"find_events","arguments":{"city":"Bilbao","radius_km":"20","view":"summary"}}
{"name":"find_events","arguments":{"type":"competition","province":"Bizkaia","query":"robótica"}}
{"name":"find_communities","arguments":{"city":"Vigo","radius_km":"35"}}
{"name":"find_events","arguments":{"type":"hackathon","free":"true"}}
{"name":"find_events","arguments":{"event_language":"en","topic":"programming"}}
{"name":"find_events","arguments":{"cfp":"open","limit":"5"}}
{"name":"find_communities","arguments":{"topic":"cloud","has_events":"true"}}
```

Pass a returned group id as `community_id` to `find_events` to see its entire agenda.
`last_event` is the day a group last met, when its Meetup page or an earlier index says so.
Groups with an event ahead come first, then the ones that met in the last year, the ones with
no known date and the ones that have been quiet for longer.
Follow `next_offset` for more results. The default is 20 and the maximum is 50.
To read everything, take `/api/v1/events.json`: one file with every event and group, renewed each day.
Use `match=all` to require every query term. `registration=open`
requires an explicit open status. `open=true` also includes unknown availability and leaves
out events whose stated sign-up day has passed.
`free=true` requires confirmed free entry, and `price_not_published` counts the events that
meet the rest of the search and do not say their price. A budget filter alone keeps unknown prices.
The CFP filter accepts `open`, `upcoming` or `listed`. Open calls require a link and
a known future closing time and are ordered by deadline. A Sessionize reminder can
settle disagreements between feeds. Other unresolved deadlines stay unconfirmed.

A recurring event comes once, with its first matching date after filters and exclusions. The
result includes `total_occurrences` before grouping, `total` after grouping, how many dates
of each series match and up to three of the following ones. Use `series=all` to get every
date. It is the default with `community_id`, which is a group's whole agenda. `view=summary` keeps dates, venues' towns, price, availability and
links compact. Retrieve full details with `id`. Student and team competitions can have
`registration=restricted`, which excludes them from `open=true`.

Courses are not events and stay out of the index: training catalogues are not read, and
the crawl report counts the courses that other sources list. A one-off workshop does count.

The `province` and `radius_km` filters use physical locations only. A radius requires
`city`, either a municipality name or a five-digit INE municipality code. Distances
are approximate straight lines between municipal centroids. A multi-venue result
reports the nearest qualifying town. For an online event scoped to a region, use
`region` with `online=true`. Geographic counts omit events without a confirmed local
venue at the requested level. See the [municipality data and licence](../data/municipalities.LICENSE).

A place can be written with any of its names: Bilbo, Donosti, Gerona, Seville, BCN, Vizcaya,
Mallorca, Costa del Sol or "Bilbao, Spain", also inside `query`. A spelling mistake is corrected
only when no place has that name and one town is clearly meant. `understood` says what a name was
taken for. "Bilbao o Vitoria" finds the events of both. When a name could be several places, the
answer is an error with their names. For a known place with no events, `no_match.nearest` has the
closest towns that have some. `api/_places.js` reads the names for every search, from
`data/places.json`. To refresh them from Wikidata, run `node scripts/places.mjs`.

## How agents show events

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

## Run locally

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
`/en/` and older `?lang=en` links still work. Shared `?event=` and `?community=` links
retrieve just that result through MCP. Event summaries link to the publisher,
registration and an iCalendar file.

The individual pages at `/evento/<id>/` and `/en/event/<id>/` are limited to 35
reviewed entries from [Sarao](https://saraoia.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
Their `web_url` points to the Spanish page. Old shared links follow it in the reader's
language. Pages, calendar downloads and preview images use the short titles, translations,
dates and other facts in `api/_sarao.js`. They never render the enriched search record.
Run `npm ci` and `npm run build -- --images` to include PNGs locally.

The daily import compares the [source catalogue](https://saraoia.com/eventos.json)
and attribution terms against the reviewed fingerprints in that file. It records
`sources.sarao.page_ids` only for matching, current entries after deduplication.
An expired, missing, changed, mixed or stale entry drops out of the pages and sitemap.
Nothing else takes its place. Review the licence, dates, registration and venue in
Sarao before updating a fingerprint with `fingerprint(feed, entry)` from
`lib/sources/sarao.mjs`. Its notes can override a provisional hour or qualify a date.

The landing page hosts Fraunces and DM Sans locally under the OFL in `web/fonts/`.
The subtitle rotates through the agent logos, including [Muse from Meta](https://apps.apple.com/us/app/muse-from-meta/id6760173601).
Visitors can cycle through sample questions about upcoming events. Each example
expires when the event starts, or at local midnight for dates without a time.
Animations respect reduced motion settings. Loops stop when the illustration
leaves the viewport or the tab is hidden.
The [FAQ](https://spaintechevents.com/#faq) also works without JavaScript.
Hosted builds show the GitHub star count from ten stars onwards. Visible tabs
refresh it through the cached `/api/stars` endpoint.
The READMEs follow the same rule: their star badge is a static icon until the repo has ten
stars, then it becomes the `github/stars` badge from shields.io.

`.github/workflows/daily.yml` crawls every morning and commits `data/events.json`. The same
workflow publishes that index and each push to `main` to AWS (`ops/aws`): the file at
`/api/v1/events.json` and the MCP server at `/mcp` (`api/mcp.js`).

## Index v3

Each event carries its title, type, topics, keywords, schedule and primary URL.
When published, the record includes venue, price, coordinates, registration status,
capacity, attendance totals and the organiser's public channels. The index omits
attendee lists. An event with several simultaneous venues can list multiple `cities`.

`events` links to `communities` by `community_id` where a public group can be matched. A
directory group whose Meetup page is gone leaves the list, unless it has a site of its own or
an event ahead (`lib/alive.mjs`, which also names the active groups the directory lacks).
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
marks a description read there. Meetup and Luma pages are not read this way.
Eventbrite and ISMS Forum are switched off, including ticket prices. The index keeps
registration links and prices supplied independently by other sources.

The file includes today's records. Search rechecks known end times against the current
instant. A missing end time keeps a listing through the local day. Date filters use
Europe/Madrid and include ongoing events. The site displays Canary Islands times for
Canarian venues. Price and sign-up status can be unknown. Confirm details at the source.

## Adding a source

The adapters in `lib/sources/` read public feeds and pages. X uses a separate optional
login. When several sources list the same event, their order in `lib/sources/index.mjs`
determines which one provides the primary link.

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

The switches in `api/_reading.js` apply to direct requests and redirects. A source
in `OFF` also leaves the previous index before the next refresh uses it as a fallback.

## The daily refresh

The workflow tests the project first and writes a per-source summary, including
the provinces with zero or one in-person listing. `npm run coverage` computes the
current totals from the local snapshot. Provincial totals may overlap because some
events have multiple venues. The directory
is fetched once per run. A denied or rate-limited endpoint stops further requests to that
endpoint. Public group pages can still work when Meetup's global search is unavailable.
Read counts precede filtering and the source totals precede deduplication.

A healthy source keeps missing future events for three days after the last sighting.
A partial read keeps them for seven. A failed source keeps previous upcoming records and
reports `stale`, and so does each site that did not answer inside a source that reads several:
what a run on another network brought stays until its day. An event read on a previous date can also have `source_stale` in search.
The daily job rejects empty or entirely failed refreshes. If at least 20 old events are
still upcoming, it also rejects an index with fewer than a quarter of that number.
`scripts/health.mjs` also stops an index that loses more than 5% of the events or communities still
upcoming, or drops 10% of them for others. Once someone has seen that it is right, run the workflow by hand with `accept_drop`.
The output is written atomically. With `--only`, the canonical `data/events.json`
keeps unselected feeds and marks them stale. Use a separate output file for experiments.

If `main` moves during the reading, `scripts/daily.sh` takes the new `main` and makes the day's commit again with
its code, from the answers it already has (`lib/answers.mjs`), up to three times.

`scripts/alert.mjs` tells the owner of a day that was not published and of a source with no good reading for two days.
It keeps one issue with the label `lectura-diaria`, which GitHub sends them by email, comments on it only when
something new fails and closes it when nothing does. A reading made elsewhere says the same with
`gh workflow run alert.yml -f why="…"`, and that it is well again with no reason.

To enable X, log in once with a dedicated account using `python scripts/x-fetch.py --login`
and put the resulting `data/x-state.json` in the repo's `X_STORAGE_STATE` secret for the
daily run. When that secret is missing the X source is simply skipped.

## Analytics

Setting `POSTHOG_PROJECT_TOKEN` on the function enables analytics for MCP handshakes, tool
lists and tool calls. The events include filters and event ids. The local preview
disables analytics.

People who come without a code are counted with a digest that lasts four weeks (`api/_callers.js`), never with an
address. `docs/mcp-users.sql` is the PostHog query that counts everybody.

The link that the site copies ends in a code of its own, `/mcp?c=…` (`web/code.js`): three characters for the
day it was made and eight at random, new with each press. The code is never kept or sent. `api/_installs.js`
sends one `mcp_install_day` a day for each link in use, with its age in four steps and a digest under a key
that lasts a week, so that a link can be counted once a day and once a week and not followed from one week to
the next. A call with a code carries no code of the address. A code older than thirteen months stops counting.
An offer to add the server goes on with the code the agent came with, or a new one. Addresses that are written
down, here and in the directories, have none, and nothing else changes with or without it.
`docs/mcp-installs.sql` counts the links.

A report of a sign-up is an event apart, `signup_reported`: event id, site, result, reason and the agent's
program, dated with the day and with no session, country or code. A report that was not accepted sends
`accepted: false` and none of what it said.
