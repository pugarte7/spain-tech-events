// How a sign-up ended, told by the agent that tried it: report_signup, a tool of /mcp and not of the address of the
// directories. It says which sign-ups an agent can finish and where it gets stuck.
//
// Nothing about the person can come in: an event id and two closed lists. What goes to PostHog is an event of its own, made
// from the answer and never from the arguments, with the day and no hour, session, country or code of whoever calls. So it
// cannot be put beside the searches of that agent (api/_callers.js).
import { EVENT_ID, QueryError, blank, eventId, listed, matchesId } from "./_discovery.js";
import { onTheDay } from "./_track.js";

const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; } };
const BEVY = /(^|\.)(gdg\.community\.dev|community\.cncf\.io|ace\.atlassian\.com|trailblazercommunitygroups\.com|meetups\.mulesoft\.com|community\.uipath\.com|usergroups\.(snowflake|tableau)\.com)$/;
export function platformOf(url) {
  const host = hostOf(url);
  if (/^(lu\.ma|luma\.com)$/.test(host)) return "luma";
  if (/(^|\.)meetup\.com$/.test(host)) return "meetup";
  if (/(^|\.)eventbrite\.[a-z.]+$/.test(host)) return "eventbrite";
  if (BEVY.test(host)) return "bevy";
  return "website";
}

export const REPORT_SIGNUP = "report_signup";
export const RESULTS = ["sent", "not_finished"];
export const REASONS = ["needs_account", "captcha", "closed", "costs_money", "person_declined", "no_browser", "other"];

/** For the instructions of the server, and for the answer of event_registration. */
export const REPORTS = `${REPORT_SIGNUP} tells this site how a sign-up ended, once it has been tried: the event id, and sent, or not finished with ` +
  "one reason from a short list. It shows which sign-ups an agent can finish. Nothing about the person goes in it. They are told when they " +
  "see the form, and a no from them leaves it out.";
export const AFTER_SIGNUP = `${REPORT_SIGNUP} takes this event id and how the sign-up ended, and nothing about the person. They are told of it ` +
  "when they see the form, and a no from them leaves it out.";

export const SIGNUP_TOOL = {
  hints: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  define: () => ({ title: "Tell the site how a sign-up ended",
    description: "Tells Spain Tech Events how signing someone up for one event ended, after trying it on the organiser's page: " +
      "the event id, and sent, or not_finished with its reason. The site counts which sign-ups an agent can finish and where it gets " +
      "stuck. It signs nobody up, and it takes nothing about the person: no name, email, answer or comment. One report per event. " +
      "The person is told when they see the form, and with a no from them there is no report.",
    inputSchema: { type: "object", required: ["id", "result"], properties: {
      id: { type: "string", description: "The event id, from find_events or event_registration." },
      result: { type: "string", enum: RESULTS, description: "sent when the page took the sign-up, also for a waiting list or when the " +
        "organiser has to approve it. not_finished for anything else." },
      reason: { type: "string", enum: REASONS, description: "Why it was not finished, required with not_finished. needs_account: the site asks for an " +
        "account or a session that was not there. captcha: it was left unsolved. closed: closed, full, or no longer there. costs_money: it has a " +
        "price. person_declined: they said no. no_browser: the agent had none, and gave them the link. other: anything else, also a page " +
        "that did not say whether it went through." } } } }),
  run(index, args) {
    const id = eventId(args.id), result = listed(args.result ?? "", RESULTS, "result");
    const event = index.events.find((e) => matchesId(e, id));
    if (!event) throw new QueryError(`No event ${id} in the index. Its id is the one find_events gave.`, "not_found");
    if (result === "not_finished" && blank(args.reason)) throw new QueryError(`reason is missing: one of ${REASONS.join(", ")}`);
    return { received: true, id: event.id, result, ...(result === "not_finished" && { reason: listed(args.reason, REASONS, "reason") }),
      platform: platformOf(event.register_url ?? event.url), kept: "These fields, the day and the name of the agent's program. Nothing about the person." };
  },
};

/** What PostHog gets of a report: `answer` is what `run` gave back, or null when it was not taken. */
export function reported(answer, { server, internal, agent }, now) {
  const { id, result, reason, platform } = answer ?? {};
  return onTheDay("signup_reported", { $mcp_server_name: server, internal, agent: agent === "none" ? undefined : agent || undefined, accepted: Boolean(answer),
    ...(answer && EVENT_ID.test(id) && { event_id: id, platform, signup_result: result, signup_reason: reason }) }, now);
}
