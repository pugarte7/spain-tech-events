// The daily reading: what it does when main moves under it, and who hears of it when it fails.
import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { client } from "../lib/http.mjs";
import { failureOf, problemsOf, tell } from "../scripts/alert.mjs";
import { build } from "../scripts/events.mjs";
import { sharpDrop, silentSources } from "../scripts/health.mjs";

const event = (n, date = "2027-02-01") => ({ id: String(n).padStart(10, "0"), date, start: date });
const many = (n) => Array.from({ length: n }, (_, i) => event(i));

test("a sharp drop is told apart from events that ended or changed their id", () => {
  const old = { events: [...many(100), event(900, "2027-01-02")], communities: many(40) };
  const next = (events, communities = many(40)) => ({ generated_at: "2027-01-10T05:00:00Z", events, communities });
  assert.equal(sharpDrop(old, next(many(100))), null, "the one that ended is not lost");
  assert.equal(sharpDrop(old, next(many(96))), null);
  assert.equal(sharpDrop(old, next(many(90))), "los eventos bajan de 100 a 90");
  const renamed = many(100).map((e) => ({ ...e, id: `f${e.id.slice(1)}`, also_ids: [e.id] }));
  assert.equal(sharpDrop(old, next(renamed)), null);
  assert.equal(sharpDrop(old, next([...many(85), ...many(20).map((e) => ({ ...e, id: `a${e.id.slice(1)}` }))])), "desaparecen 15 de 100 eventos (15 %)");
  assert.equal(sharpDrop(old, next(many(100), many(30))), "las comunidades bajan de 40 a 30");
});

test("a source is told when no reading of two days could read it", async () => {
  const down = { crawl: async () => { throw new Error("403 example.org"); } }, up = { crawl: async () => [] };
  const read = async (previous, day, source = down) => build({ sources: { a: source }, directory: [], previous, now: new Date(`${day}T10:00:00Z`), http: client({ fetchImpl: async () => new Response("", { status: 404 }), interval: 0 }) });
  const fine = await read(null, "2027-01-01", up), one = await read(fine, "2027-01-02"), again = await read(one, "2027-01-02"), two = await read(again, "2027-01-03");
  assert.deepEqual([fine, one, again, two].map((i) => i.sources.a.last_ok), [undefined, "2027-01-01", "2027-01-01", "2027-01-01"]);
  assert.deepEqual([fine, one, again].flatMap(silentSources), []);
  assert.deepEqual(silentSources(two), [{ name: "a", last_ok: "2027-01-01", error: "403 example.org" }]);
  assert.deepEqual(silentSources(await read(two, "2027-01-04", up)), []);
});

// GitHub's issues, as far as scripts/alert.mjs uses them.
function github() {
  const issues = [], comments = [];
  const api = async (method, path, body) => {
    const number = Number(/issues\/(\d+)/.exec(path)?.[1]), issue = issues.find((i) => i.number === number);
    if (method === "GET") return [...issues].reverse();
    if (method === "PATCH") return Object.assign(issue, body);
    if (path.endsWith("/comments")) return comments.push(body.body);
    return issues.push({ number: issues.length + 1, state: "open", user: { login: "github-actions[bot]" }, ...body });
  };
  const say = (who, day, why, sources = {}) => tell(api, { repo: "o/r", owner: "o", who, run: "https://github.com/o/r/actions/runs/1",
    problems: problemsOf(who, { today: day, why, ...(who === "github" && { index: { generated_at: `${day}T10:00:00Z`, sources } }) }) });
  return { issues, comments, say };
}
const down = { a: { stale: true, last_ok: "2027-01-01", error: "403 `@x`\nexample.org" } };

test("the owner gets one issue, a comment for each new problem and the end of it", async () => {
  const { issues, comments, say } = github();
  assert.equal(await say("github", "2027-01-02", null), "nothing new");
  assert.equal(await say("mac", "2027-01-03", "fallan las pruebas: a;b"), "opened");
  assert.deepEqual([issues[0].assignees, issues[0].labels], [["o"], ["lectura-diaria"]]);
  assert.match(issues[0].body, /^- \*\*La lectura del Mac del 3 de enero no se ha publicado\.\*\* Motivo: `fallan las pruebas: a;b`\n/);
  assert.equal(await say("github", "2027-01-03", null, down), "commented");
  assert.match(comments[0], /La fuente `a` falla desde hace dos días o más\.\*\* La última lectura buena fue la del 1 de enero\. Error: `403 @x example\.org`/);
  assert.equal(await say("github", "2027-01-04", null, down), "nothing new", "the same problem is told once");
  assert.equal(await say("mac", "2027-01-04", "sin red"), "commented", "another day without publishing is");
  assert.equal(await say("mac", "2027-01-05", ""), "updated");
  assert.equal(await say("github", "2027-01-05", null), "closed");
  assert.deepEqual([issues.length, issues[0].state, comments.length], [1, "closed", 3]);
});

test("an issue the owner closes stays closed until something else fails", async () => {
  const { issues, say } = github();
  await say("github", "2027-01-03", null, down);
  issues[0].state = "closed";
  assert.equal(await say("github", "2027-01-04", null, down), "nothing new");
  assert.equal(await say("github", "2027-01-05", null), "updated");
  assert.equal(await say("github", "2027-01-08", null, down), "opened", "it was fixed and has failed again");
  issues[1].state = "closed";
  assert.equal(await say("github", "2027-01-09", failureOf({ TEST: "success", CRAWL: "failure", WHY: "x" }), down), "opened");
});

test("why a day was not published", () => {
  assert.equal(failureOf({ TEST: "success", CRAWL: "success", DEPLOY: "success" }), null);
  assert.match(failureOf({ TEST: "failure", CRAWL: "skipped", DEPLOY: "skipped" }), /pruebas de main/);
  assert.equal(failureOf({ TEST: "success", CRAWL: "failure", DEPLOY: "skipped", WHY: "main ha cambiado" }), "main ha cambiado");
  assert.match(failureOf({ TEST: "success", CRAWL: "cancelled", DEPLOY: "skipped", WHY: "" }), /cortado/);
  assert.match(failureOf({ TEST: "success", CRAWL: "success", DEPLOY: "failure" }), /no han llegado a la web/);
});

test("a second pass takes the answers of the first and asks no site again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "answers-"));
  const { keptAnswers } = await import("../lib/answers.mjs");
  let asked = 0;
  const pass = () => client({ interval: 0, answers: keptAnswers(dir), fetchImpl: async (url) => { asked++; return new Response("hola", { status: url.includes("no") ? 403 : 200 }); } });
  const read = async (http) => [await http.text("https://a.test/"), await http.text("https://b.test/no").catch((e) => [e.message, e.status]), [...http.refused], [...http.failed], [...http.answered]];
  const first = await read(pass()), second = await read(pass());
  assert.deepEqual(first, ["hola", ["403 b.test", 403], [["b.test", 403]], ["b.test"], ["a.test"]]);
  assert.deepEqual(second, first);
  assert.equal(asked, 2);
});

// scripts/daily.sh in a repository of its own, whose reading writes a list and may push to main meanwhile.
function repository(events) {
  const root = mkdtempSync(join(tmpdir(), "daily-")), origin = join(root, "origin.git"), work = join(root, "work"), other = join(root, "other");
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t.test", "-c", "init.defaultBranch=main", ...args], { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  git(root, "init", "-q", "--bare", origin);
  git(root, "clone", "-q", origin, work);
  mkdirSync(join(work, "scripts")); mkdirSync(join(work, "data"));
  cpSync("scripts/daily.sh", join(work, "scripts/daily.sh"));
  const files = { "package.json": JSON.stringify({ name: "x", version: "1.0.0", type: "module", scripts: { test: "node --test" } }),
    "package-lock.json": JSON.stringify({ name: "x", version: "1.0.0", lockfileVersion: 3, packages: { "": { name: "x", version: "1.0.0" } } }),
    "code.txt": "old", "data/events.json": "[]", "data/search-pages.json": "{}", "scripts/site.mjs": "", "scripts/health.mjs": "", "scripts/events.mjs": events,
    "one.test.mjs": `import { test } from "node:test"; import { readFileSync } from "node:fs";\ntest("the data is right", () => { if (readFileSync("data/events.json", "utf8").includes("bad")) throw new Error("no"); });
test("the tests do not get what the reading uses", () => { const { ATS_CAMOUFOX, CRAWL_ANSWERS, X_EXPECTED } = process.env; if (ATS_CAMOUFOX || CRAWL_ANSWERS || X_EXPECTED) throw new Error("no"); });` };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(work, name), text);
  git(work, "add", "."); git(work, "commit", "-qm", "start"); git(work, "push", "-q", "origin", "main");
  git(root, "clone", "-q", origin, other);
  const { NODE_TEST_CONTEXT, ...env } = process.env, output = join(root, "output");
  writeFileSync(output, "");
  const { status } = spawnSync("bash", ["scripts/daily.sh"], { cwd: work, encoding: "utf8", env: { ...env, GITHUB_OUTPUT: output, OTHER: other, ATS_CAMOUFOX: "1", X_EXPECTED: "1",
    GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t.test" } });
  return { status, why: readFileSync(output, "utf8").trim(), show: (file) => git(origin, "show", `main:${file}`), log: git(origin, "log", "--format=%s", "main").split("\n") };
}
const reading = (moves) => `import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"; import { execSync } from "node:child_process";
const { OTHER, CRAWL_ANSWERS } = process.env, count = OTHER + "/../count", pass = existsSync(count) ? Number(readFileSync(count, "utf8")) + 1 : 1;
writeFileSync(count, String(pass));
if (pass <= ${moves}) execSync(\`cd \${OTHER} && git pull -q && echo new\${pass} > code.txt && git commit -qam "Change \${pass}" && git push -q\`);
writeFileSync("data/events.json", JSON.stringify({ pass, code: readFileSync("code.txt", "utf8").trim(), answers: Boolean(CRAWL_ANSWERS) }));`;

test("a change on main while it reads does not lose the day", () => {
  const calm = repository(reading(0));
  assert.deepEqual([calm.status, calm.why, calm.log.length], [0, "", 2]);
  const { status, why, show, log } = repository(reading(1));
  assert.deepEqual([status, why], [0, ""]);
  assert.match(log[0], /^Events \d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(log.slice(1), ["Change 1", "start"], "one commit with the data, on top of the change");
  assert.deepEqual(JSON.parse(show("data/events.json")), { pass: 2, code: "new1", answers: true }, "read again with the new code");
  assert.equal(show("code.txt"), "new1");
});

test("a day that cannot be published says why and leaves main as it was", () => {
  const busy = repository(reading(3));
  assert.deepEqual([busy.status, busy.why, busy.log[0]], [1, "why=main ha cambiado tres veces mientras se leía", "Change 3"]);
  const bad = repository(`import { writeFileSync } from "node:fs"; writeFileSync("data/events.json", "bad");`);
  assert.deepEqual([bad.status, bad.why, bad.log.length], [1, "why=con los datos nuevos fallan estas pruebas: the data is right", 1]);
  const none = repository("process.exit(1)");
  assert.deepEqual([none.status, none.why], [1, "why=la lectura no ha dado un índice que se pueda publicar"]);
});
