// How many of the links that people copy are used, and how many again another day, without knowing whose they are.
//
// The code at the end of the address (web/code.js) says the day it was made and nothing else. It is read here, never kept and
// never sent. PostHog gets an event apart from the calls, one a day for each link: how old the link is, in four steps, and a
// digest under a key that lasts a week. The same link has the same digest until Sunday and another one the week after, and once
// a deploy has left the key out (scripts/caller-keys.mjs) nobody, us included, can put the two together or go back to the code.
// It says nothing of what was asked, by whom or from where. A call that brings a code is not counted by its address too
// (api/_callers.js). No answer depends on the code: with none, or with one that says nothing, all works the same.
import { createHmac } from "node:crypto";
import { DAY, FIRST, KEYS, dayOf, weekOf } from "./_callers.js";
import { onTheDay } from "./_track.js";

const LETTERS = "23456789abcdefghjkmnpqrstuvwxyz", SHAPE = new RegExp(`^[${LETTERS}]{11}$`);
// Thirteen months, the most that Spain's data protection agency gives to a mark of this kind (its guide of January 2024).
const LASTS = 395;

/** The code of an address and its age in days, or null when it has none or one that nobody could have copied yet. */
export function codeIn(params, now = Date.now()) {
  const code = params.get("c");
  if (!SHAPE.test(code ?? "")) return null;
  const made = [...code.slice(0, 3)].reduce((n, letter) => n * LETTERS.length + LETTERS.indexOf(letter), 0), age = dayOf(now) - FIRST - made;
  return age < 0 ? null : { code, age, counts: age <= LASTS };
}

/** The code to go on with: the one it came with while it counts, or undefined, and then who writes an address makes a new one. */
export const goingOn = (link) => (link?.counts ? link.code : undefined);

const madeOn = (age, now) => (age === 0 ? "today" : dayOf(now) - age >= Date.parse(weekOf(now)) / DAY ? "this_week" : age <= 30 ? "this_month" : "older");

// What this copy of the function has already said today. Others may say it again, so the digests are what is counted.
let told = { day: 0, links: new Set() };
/** The event of a link in use, or null when there is nothing to say: it is too old, it was said today, or there is no key. */
export function installDay(link, { server, internal }, { now = Date.now(), keys = KEYS } = {}) {
  const key = keys[`week-${weekOf(now)}`], day = dayOf(now);
  if (!link?.counts || !key) return null;
  const week = createHmac("sha256", key).update(link.code).digest("hex").slice(0, 16), said = `${week} ${internal}`;
  if (told.day !== day) told = { day, links: new Set() };
  if (told.links.has(said)) return null;
  told.links.add(said);
  return onTheDay("mcp_install_day", { $mcp_server_name: server, internal, made: madeOn(link.age, now), week_digest: week }, now);
}
