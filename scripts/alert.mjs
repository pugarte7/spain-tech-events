// Tells the owner that the daily reading needs a look. It is one issue of this repository,
// opened by GitHub's own bot and assigned to them, so that GitHub writes to them: nobody is
// told of an issue that their own account opens.
//
// There are two readings, GitHub's (daily.yml) and the owner's Mac (alert.yml), and each one
// says only its own problems. The issue holds the list of both. A new problem is a new comment,
// one that goes on says nothing again, and the issue closes by itself when none is left. If the
// owner closes it first, what they have already read does not open another.
//
// The issue is public: what goes in it is the name of a source, its error and counts.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dayOf } from "../api/_events.js";
import { silentSources } from "./health.mjs";

export const LABEL = "lectura-diaria";
const BOT = "github-actions[bot]";
const STATE = /<!-- problemas (.*?) -->/s;
const READERS = { github: "La lectura de GitHub", mac: "La lectura del Mac" };
const long = (day) => new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(day));
// Some of it comes from the pages that are read: as code, it links to nobody and nothing.
const quoted = (text) => `\`${String(text ?? "").replace(/[`\s]+/g, " ").trim().slice(0, 400)}\``;

/** The problems of one reading, each with the key that says whether it was told already. */
export function problemsOf(who, { today, why, index }) {
  const failed = why ? [{ key: `${who}:${today}`, text: `**${READERS[who]} del ${long(today)} no se ha publicado.** Motivo: ${quoted(why)}` }] : [];
  const silent = index ? silentSources(index).map(({ name, last_ok, error }) => ({ key: `fuente:${name}`,
    text: `**La fuente ${quoted(name)} falla desde hace dos días o más.** La última lectura buena fue la del ${long(last_ok)}. Error: ${quoted(error)}` })) : [];
  return [...failed, ...silent];
}

const list = (problems) => problems.map((p) => `- ${p.text}`).join("\n");
const bodyOf = (state, run) => `${list(Object.values(state).flat())}

Mientras tanto la web enseña los últimos datos buenos. Este aviso se cierra solo cuando todo vuelve a ir bien. Si lo cierras antes, no se repite lo que ya dice.${run ? `\n\n[Ver la ejecución](${run})` : ""}

<!-- problemas ${JSON.stringify(state).replace(/-->/g, "")} -->`;
function stateOf(issue) {
  try { return JSON.parse(STATE.exec(issue?.body ?? "")?.[1] ?? "{}"); } catch { return {}; }
}

/** Brings the issue up to date with the problems of one reading, and says what it did. `api(method, path, body)` calls GitHub. */
export async function tell(api, { repo, owner, who, problems, run }) {
  const found = await api("GET", `/repos/${repo}/issues?labels=${LABEL}&state=all&sort=created&direction=desc&per_page=20`);
  const issue = found.find((i) => !i.pull_request && i.user?.login === BOT), open = issue?.state === "open";
  const before = stateOf(issue), state = { ...before, [who]: problems };
  const told = new Set(Object.values(before).flat().map((p) => p.key)), fresh = problems.filter((p) => !told.has(p.key));
  const all = Object.values(state).flat(), at = `/repos/${repo}/issues/${issue?.number}`;
  if (fresh.length && !open) {
    await api("POST", `/repos/${repo}/issues`, { title: "La lectura diaria necesita que la mires", body: bodyOf(state, run), labels: [LABEL], assignees: [owner] });
    return "opened";
  }
  if (!issue || JSON.stringify(before) === JSON.stringify(state)) return "nothing new";
  await api("PATCH", at, { body: bodyOf(state, run) });
  if (fresh.length) await api("POST", `${at}/comments`, { body: `${list(fresh)}${run ? `\n\n[Ver la ejecución](${run})` : ""}` });
  if (fresh.length) return "commented";
  if (all.length || !open) return "updated";
  await api("POST", `${at}/comments`, { body: "Arreglado: la lectura diaria vuelve a ir bien." });
  await api("PATCH", at, { state: "closed", state_reason: "completed" });
  return "closed";
}

/** Why GitHub's reading was not published, from the results of the jobs of daily.yml, or null. */
export function failureOf({ TEST, CRAWL, DEPLOY, WHY }) {
  if (TEST !== "success") return "fallan las pruebas de main, y sin ellas no se lee";
  if (CRAWL !== "success") return WHY || "la lectura se ha cortado antes de acabar";
  return DEPLOY === "success" ? null : "los datos están guardados, pero no han llegado a la web";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { env } = process, who = env.WHO === "mac" ? "mac" : "github", today = dayOf(new Date().toISOString());
  const problems = problemsOf(who, who === "mac" ? { today, why: env.WHY?.trim() }
    : { today, why: failureOf(env), index: JSON.parse(readFileSync("data/events.json", "utf8")) });
  const api = async (method, path, body) => {
    const answer = await fetch(`https://api.github.com${path}`, { method, ...(body && { body: JSON.stringify(body) }),
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${env.GITHUB_TOKEN}`, "x-github-api-version": "2022-11-28" } });
    if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status}`);
    return answer.json();
  };
  console.log(await tell(api, { repo: env.GITHUB_REPOSITORY, owner: env.GITHUB_REPOSITORY_OWNER, who, problems,
    run: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` }));
}
