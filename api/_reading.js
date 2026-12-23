// How this project presents itself to every site it reads.
export const AGENT = "events-index-bot/1.0";

// One switch per site whose terms may not allow what the index does. Add its
// name to OFF and nothing of it is read again: neither the daily crawl nor the
// sign-up form that the MCP reads live. Its events leave in the next refresh,
// except those that another source also lists.
export const OFF = []; // "eventbrite", "luma", "ted", "ismsforum", "dimedu"

export const SITES = {
  eventbrite: { sources: ["eventbrite"], hosts: /(?:^|\.)eventbrite\.[a-z.]+$/ },
  luma: { sources: ["luma", "luma-calendars", "luma-cities", "luma-extra", "exponential"], hosts: /(?:^|\.)(?:lu\.ma|luma\.com)$/ },
  ted: { sources: ["tedx"], hosts: /(?:^|\.)ted\.com$/ },
  ismsforum: { sources: ["ismsforum"], hosts: /(?:^|\.)ismsforum\.(?:com|es)$/ },
  dimedu: { sources: ["dimedu"], hosts: /(?:^|\.)(?:dimglobal\.ning\.com|peremarques\.net)$/ },
};

export const switchedOff = (host, off = OFF) => off.some((site) => SITES[site].hosts.test(host));
export const sourcesOff = (off = OFF) => off.flatMap((site) => SITES[site].sources);
