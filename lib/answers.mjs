// What each address answered, kept for one run. When main moves while the daily run
// reads, the second pass takes the answers from here: no site is asked twice, and
// none of the waits between two requests are repeated (scripts/daily.sh).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Answers kept in `dir`, or null without one. An answer is { text } or { status, message }. */
export function keptAnswers(dir) {
  if (!dir) return null;
  mkdirSync(dir, { recursive: true });
  const file = (request) => join(dir, createHash("sha256").update(JSON.stringify(request)).digest("hex"));
  return {
    get: (request) => (existsSync(file(request)) ? JSON.parse(readFileSync(file(request), "utf8")) : null),
    set: (request, answer) => writeFileSync(file(request), JSON.stringify(answer)),
  };
}
