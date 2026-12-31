// How many people use the server, without knowing who: what an agent does here goes to PostHog with a code that is the same
// for the same person for four weeks and means nothing afterwards. docs/mcp-users.sql counts them.
//
// The code is a digest of the connection's address, or of the anonymous user id ChatGPT sends, under a random key. The keys
// of these four weeks and of the next are in the function's package and nowhere else: each deploy carries them over and
// leaves out the ones of the past (scripts/caller-keys.mjs). From then on nobody, us included, can work out which address
// gave which code. Until then whoever holds the key could, so it is never sent, logged or shown.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";

export const DAY = 86_400_000;
const WEEKS_4 = 28;
// A Monday. Periods start on Mondays in Spain, so a week is never split in two.
export const FIRST = Date.UTC(2026, 11, 28) / DAY;
const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" });

/** Days since 1970, by Spain's clock. */
export const dayOf = (now) => Date.parse(madrid.format(now)) / DAY;
const monday = (now, ahead, days) => new Date((FIRST + (Math.floor((dayOf(now) - FIRST) / days) + ahead) * days) * DAY).toISOString().slice(0, 10);
/** The Monday the four weeks of `now` started on, `ahead` periods later. */
export const periodOf = (now, ahead = 0) => monday(now, ahead, WEEKS_4);
/** The Monday of the week of `now`, `ahead` weeks later. */
export const weekOf = (now, ahead = 0) => monday(now, ahead, 7);

export const KEYS_FILE = "caller-keys.json";
// None outside production: calls then go uncounted, never with an address.
export let KEYS = {};
try { KEYS = JSON.parse(readFileSync(new URL(`../${KEYS_FILE}`, import.meta.url), "utf8")); }
catch (e) { if (process.env.STE_ENV === "production") console.error("caller keys unavailable:", e?.code ?? "unreadable"); }

// An IPv6 connection gets a whole /64 and its devices change address within it every day, so the first half is the connection.
export function connection(ip) {
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [head, tail] = ip.toLowerCase().split("::").map((part) => part.split(":").filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

// Behind some offices' proxies the header has an address of their own network, which is the same in many others.
const INSIDE = /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.|^0:0:0:0$|^f[cd]..:|^fe[89ab].:/;
function addressOf(headers) {
  const ip = String(headers["x-forwarded-for"] ?? "").split(",").pop().trim();
  const from = isIP(ip) ? connection(ip) : "";
  return INSIDE.test(from) ? "" : from;
}

// Chats whose own servers call for everybody: the address says nothing of the person. The same goes for the United States,
// where the agents in the cloud and the rented machines are, each run from another address. Claude Code opens links from
// the person's own machine, as "Claude-User (claude-code/2.1.358; …)".
const SHARED = /^claude-user$|\bclaude-user\/\d|openai-mcp|chatgpt-user|perplexity-user|mistralai-user|meta-external|muse-custom-connector|^google$/i;
const agentOf = (headers) => String(headers["user-agent"] ?? "").trim();

/** What tells this caller from another, and how it was told. */
export function identity(headers, msg) {
  for (const m of Array.isArray(msg) ? msg : [msg]) {
    const subject = m?.params?._meta?.["openai/subject"];
    if (typeof subject === "string" && subject.length >= 8) return { by: "account", id: subject.slice(0, 256) };
  }
  const id = addressOf(headers);
  if (!id || SHARED.test(agentOf(headers)) || headers["cloudfront-viewer-country"] === "US") return { by: "shared" };
  return { by: "address", id };
}

/** What an event says of who is behind it: `via` the "connector" or only the "link", how they are told apart, and the code.
 * A `link` with a code of its own is counted apart (api/_installs.js), and then nothing here tells one caller from another. */
export function caller(via, headers, msg, { now = Date.now(), keys = KEYS, link } = {}) {
  if (link) return { ste_via: via, ste_caller_by: "install" };
  const { by, id } = identity(headers, msg), key = id && keys[periodOf(now)];
  return { ste_via: via, ste_caller_by: by,
    ...(key && { ste_caller: createHmac("sha256", key).update(`${by}\n${id}`).digest("hex").slice(0, 16) }) };
}

// A browser's visit is not an agent's: web/count.js counts the people, and the rest are crawlers that pass for one.
const BROWSER = /^Mozilla\/5\.0 \((?!compatible)/;
/** The same for a page that an agent opens with only the link. */
export const opener = (headers, options) => (BROWSER.test(agentOf(headers)) ? {} : caller("link", headers, null, options));
