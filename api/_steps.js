// What a person does on the cards of a chat, on its way to PostHog. The view sends each step to a POST on /api/events
// (_cards/chat.js), since a connector's view may only reach addresses of its own. Anyone can write to that address: a
// step with anything that is not on these lists is refused whole, and nothing else of the request goes on, its IP included.
import { EVENT_ID, SITE } from "./_discovery.js";
import { TYPE_NAMES } from "./_events.js";
import { event } from "./_track.js";

export const STEPS_URL = `${SITE}/api/events`;
const LONGEST = 200;
// Whether it says which event it was, besides its type.
const STEPS = { saved: false, passed: false, asked: true, page: true, signup: true };
const TYPES = new Set([...TYPE_NAMES, "course"]);

/** The event for PostHog of one step, as text, or null when it is not one. */
export function cardStep(text, internal) {
  let said;
  try { said = text.length <= LONGEST && JSON.parse(text); } catch { return null; }
  if (!said || !Object.values(said).every((v) => typeof v === "string")) return null;
  const { view, step, event_type, event_id, ...unknown } = said;
  if (Object.keys(unknown).length || !/^view_\d{1,10}$/.test(view) || !Object.hasOwn(STEPS, step ?? "") || !TYPES.has(event_type)) return null;
  if (STEPS[step] ? !EVENT_ID.test(event_id) : event_id !== undefined) return null;
  return event("card_step", { step, surface: "chat", $mcp_server_name: "spain-tech-events", event_type, event_id,
    internal: internal || undefined, $geoip_disable: true, $process_person_profile: false }, view);
}
