# Spain Tech Events in Claude

The Spain Tech Events connector lets Claude search upcoming tech events and communities in Spain:
meetups, conferences, hackathons, workshops, talks, competitions, networking, TEDx and open calls
for speakers. The list is read again every day from public calendars, event lists and the organisers' own pages.

Its four tools only read. It needs no account or key, and no tool signs anybody up. A button on the cards can ask Claude
to fill in the organisers' forms: [what it does](#the-sign-me-up-button) is below.

## Set it up

1. In Claude, open [Connectors](https://claude.ai/customize/connectors), look for Spain Tech Events and press **Connect**.
   There is nothing to sign in to.
2. Ask about events in a new conversation. Claude may ask for permission the first time it uses a tool.

If it is not in the directory yet,
[add it as a custom connector](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spain%20Tech%20Events&connectorUrl=https%3A%2F%2Fspaintechevents.com%2Fapi%2Fmcp):
the name and the address, `https://spaintechevents.com/api/mcp`, are already written.

In Claude Code: `claude mcp add --transport http --scope user spain-tech-events https://spaintechevents.com/api/mcp`

## Things to ask

- "What AI events are there in Madrid in January?"
- "Find free hackathons in Spain that students can join."
- "Which conferences in Spain have an open call for speakers, and when does each one close?"
- "Is there a Python group near Vigo?"
- "How do I sign up for the second one, and does it need an account?"

Places can be written with any of their names, such as Donosti, Seville or BCN.

## The tools

| Tool | What it does | Writes anything |
|---|---|---|
| `find_events` | Searches events by subject, place, dates, price, type or size, and shows them as cards | No |
| `find_communities` | Searches tech groups, including the ones with no event announced | No |
| `event_registration` | Says how sign-up works for one event: state, price, whether it asks for an account and the link | No |
| `list_filters` | Lists the values each filter takes, and when each source was last read | No |

On the cards, a heart saves an event and a cross passes it. Links open the organiser's page.

## The "Sign me up" button

Under **Saved**, the button **Sign me up for this one** (or **for these 2**) writes this message in the conversation, in your
name, with the ids of the events you saved:

> Sign me up for these events from Spain Tech Events: 7c9543e6c0, 053be5d63c. Fill in each sign-up, show it to me and send
> it only when I say yes.

- **Claude fills in the forms only if it has a browser**, such as [Claude in Chrome](https://claude.com/claude-in-chrome). It works on
  the organisers' pages, outside this connector.
- **Without a browser**, Claude tells you how each sign-up works, what it costs, whether it needs an account and, for
  events on Luma, what the form asks. It gives you the link and you send it yourself.
- **The message asks Claude to wait for your yes** before it sends anything. Read each form when Claude shows it to you: a
  sign-up can share your name, your email and your answers with the organiser.

You can also save events and open their pages yourself, without the button.

## If something does not work

- **No events for a place.** Ask for the nearest ones, or for more dates. Claude also gets the closest towns that have
  events. Online events are left out of a search by place, so ask for them apart.
- **Claude says the place could be several.** Write the province too, or the name as Claude gives it.
- **A price, a date or the state of the sign-up is wrong.** The list is a daily copy. The organiser's page has the current
  one, and its link is in every event.
- **An event is missing.** Not every calendar is read. [Open an issue](https://github.com/pugarte7/spain-tech-events/issues)
  with its link.
- **No cards.** They appear in Claude on the web, on the desktop and on the phone. Claude Code answers with text and links.
- **"The events index is temporarily unavailable."** Try again in a few minutes. If it goes on, open an issue.
- **The connector does not answer.** Disconnect it and connect it again in [Connectors](https://claude.ai/customize/connectors).

## Privacy

From the conversation, the server receives only the search: the filters, the event ids and the words Claude sends. The
cards also tell it each step taken on them: an event saved, passed or opened, or the button pressed. The server sends
those counts to PostHog, in the European Union, with nothing that says who you are and without your IP address. The full
text is in the [privacy notice](https://spaintechevents.com/en/privacy/).

## The site's other address

This connector is `https://spaintechevents.com/api/mcp`, with the four tools above and nothing else. The site also has
`https://spaintechevents.com/mcp`, which people paste into any assistant. It searches the same events, and it has what the
connector does not:

- **A fifth tool, `report_signup`**, which writes: it tells the site the event id and how a sign-up ended, sent or not finished
  and why. It takes nothing about the person.
- **A page for a browser**, which explains how to search.

There, a request with no MCP session or protocol header, or one sent by curl, wget, python-requests or PowerShell, gets from
`find_events` two more things beside the events:

- **The cards as HTML.** Their code is all there: they load nothing from other sites and send nothing. Showing them is optional.
- **An offer to add this server to the assistant.** It is one question for the person, after the events, and it says how each
  assistant adds a server. The assistant adds it only after a yes. After a no, or with no answer, nothing changes.

The page of a search has the same offer. The connector never sends any of this, whatever the request looks like: its tools and
results are the ones described above.

## Support

[Open an issue on GitHub](https://github.com/pugarte7/spain-tech-events/issues). Issues are public, so leave
personal information out of them. Spain Tech Events is a personal project and is not part of Anthropic. Its code
is public and [free for noncommercial use](../LICENSE).
