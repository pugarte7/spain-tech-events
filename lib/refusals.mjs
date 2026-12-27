// Sites that do not want to be read, and what is remembered of the ones that
// refuse a request: after a week of refusals they are not asked again.

/** Their terms or their robots.txt forbid automated reading (checked 2026-12-23). */
export const UNREAD = new Set(["devpost.com", "www.palcongres-vlc.com", "palcongres-vlc.com", "grafana.com", "taigranada.com", "www.taigranada.com",
  "linktr.ee", "event.idc.com", "www.odoo.com", "globalai.community"]);

/** Hosts somebody has looked at, with the day. Refusals up to that day no longer count. */
export const LOOKED_AT = {}; // "example.org": "2027-01-10"

const WEEK = 7;
const current = ([host, r]) => !(LOOKED_AT[host] >= r.last);

export const closedHosts = (refusals = {}) => new Set(Object.entries(refusals).filter((entry) => current(entry) && entry[1].days >= WEEK).map(([host]) => host));

/** The refusals to publish with the index: a day more for the hosts that refused today, none for those that answered. */
export function remember(refusals = {}, { refused = new Map(), answered = new Set() } = {}, today) {
  const kept = Object.fromEntries(Object.entries(refusals).filter((entry) => current(entry) && (refused.has(entry[0]) || !answered.has(entry[0]))));
  for (const [host, status] of refused) {
    const before = kept[host];
    kept[host] = { status, since: before?.since ?? today, last: today, days: (before?.days ?? 0) + (before?.last === today ? 0 : 1) };
  }
  return kept;
}
