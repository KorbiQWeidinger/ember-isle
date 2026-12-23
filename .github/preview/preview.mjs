// Pull request previews: every open pull request is online at /pr-preview/pr-<number>/, next to the real site.
//   node .github/preview/preview.mjs prepare <pr>            find the commit to build: the pull request merged with main
//   node .github/preview/preview.mjs rebuild                 build every open pull request again, after main changed
//   node .github/preview/preview.mjs rebase <dist> <base>    make a build work inside a folder
//   node .github/preview/preview.mjs status <pr> <state>     show a state at the top of the description
//   node .github/preview/preview.mjs collect <dist>          add the newest build of every open pull request to the site
//   node .github/preview/preview.mjs announce <live|failed>  tell those pull requests how publishing went
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SITE = "https://ember-isle.korbis.dev";
const LIMIT = 900e6; // GitHub Pages takes sites up to 1 GB
const COLLECTED = "collected-previews.json";
const { GITHUB_REPOSITORY: REPO, GITHUB_TOKEN, GITHUB_RUN_ID, GITHUB_WORKFLOW_SHA } = process.env;

const START = "<!-- preview:start -->";
const END = "<!-- preview:end -->";
const ALT = {
  building: "The preview is being built",
  live: "The preview is live, open it",
  failed: "The preview failed",
  closed: "The preview is closed",
  conflict: "No new preview: the pull request has conflicts with main",
};

export const baseOf = (pr) => `/pr-preview/pr-${pr}/`;

async function api(path, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${REPO}${path && `/${path}`}`, {
    ...options,
    headers: { authorization: `Bearer ${GITHUB_TOKEN}`, accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`);
  return response;
}

async function all(path, key) {
  const items = [];
  for (let page = 1; ; page++) {
    const data = await (await api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`)).json();
    const batch = key ? data[key] : data;
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

// Vite's --base moves the files it knows. Addresses written as text ("/models/hero.glb") still point at the real site,
// so those that start with something this build contains are moved too.
export function rebaseText(text, base, names) {
  const known = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const moved = known ? text.replace(new RegExp(`(["'\`]|url\\()/(?=(?:${known})(?:[/"'\`?#)]))`, "g"), `$1${base}`) : text;
  return moved.replace(/(\shref=["'])\/(?=["'])/g, `$1${base}`);
}

function rebase(dist, base) {
  const names = readdirSync(dist);
  for (const file of readdirSync(dist, { recursive: true })) {
    if (!/\.(html|js|css|json)$/.test(file)) continue;
    const path = join(dist, file);
    writeFileSync(path, rebaseText(readFileSync(path, "utf8"), base, names));
  }
}

export function pagesIn(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(folder, entry.name, "index.html")))
    .map((entry) => entry.name)
    .sort();
}

// A pull request about the wardrobe opens the wardrobe: pages named in the path of a changed file come first.
export function order(pages, files) {
  const changed = pages.filter((page) => files.some((file) => file.split("/").includes(page)));
  const rest = pages.filter((page) => !changed.includes(page));
  return [...changed, "", ...rest];
}

export function block(state, { pr, sha, main, build, pages = [""] }) {
  const image = `https://raw.githubusercontent.com/${REPO}/${GITHUB_WORKFLOW_SHA}/.github/preview/${state}.svg`;
  const log = `https://github.com/${REPO}/actions/runs/${GITHUB_RUN_ID}`;
  const address = (page) => `${SITE}${baseOf(pr)}${page && `${page}/`}?v=${build}`; // a new build is never taken from the cache
  const name = (page) => (page ? page[0].toUpperCase() + page.slice(1).replaceAll("-", " ") : "Start page");
  const time = new Date().toLocaleString("en-GB", {
    timeZone: "Europe/Berlin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const commit = (id) => `<code>${id.slice(0, 7)}</code>`;
  const facts = [main ? `${commit(sha)} with main ${commit(main)}` : commit(sha), time, `<a href="${log}">Log</a>`];
  const links = state === "live" ? pages.map((page) => `<a href="${address(page)}"><b>${name(page)}</b></a>`) : [];
  return [
    START,
    `<a href="${state === "live" ? address(pages[0]) : log}"><img src="${image}" alt="${ALT[state]}" width="720"></a>`,
    `<br><sub>${[...links, ...facts].join(" &nbsp;·&nbsp; ")}</sub>`,
    END,
  ].join("\n");
}

// The block is the first thing to be seen. Invisible comments at the very top stay in front of it.
export function place(body, text) {
  const from = body.indexOf(START);
  const to = body.indexOf(END, from);
  if (from >= 0 && to > from) return body.slice(0, from) + text + body.slice(to + END.length);
  const comments = body.match(/^(?:\s*<!--[\s\S]*?-->)*/)[0].trim();
  const rest = body.trimStart().slice(comments.length).trimStart();
  return [...(comments ? [comments] : []), text, "", rest].join("\n");
}

async function show(state, pull, details) {
  // Read again: somebody may have edited the description in the meantime.
  const { body } = await (await api(`pulls/${pull.number}`)).json();
  const text = block(state, { pr: pull.number, sha: pull.head.sha, ...details });
  await api(`pulls/${pull.number}`, { method: "PATCH", body: JSON.stringify({ body: place(body ?? "", text) }) });
}

async function prepare(number) {
  let pull;
  // GitHub works out the merge with main when asked, which takes a moment.
  for (let tries = 0; tries < 10; tries++) {
    pull = await (await api(`pulls/${number}`)).json();
    if (pull.state !== "open" || pull.mergeable !== null) break;
    await new Promise((done) => setTimeout(done, 3000));
  }
  const ready = pull.state === "open" && pull.head.repo?.full_name === REPO && pull.mergeable === true;
  if (pull.state === "open" && pull.mergeable === null) throw new Error("GitHub did not say whether this can be merged");
  if (ready) await show("building", pull);
  else if (pull.state === "open" && pull.mergeable === false) await show("conflict", pull);
  appendFileSync(process.env.GITHUB_OUTPUT, `ready=${ready}\nhead=${pull.head.sha}\nmerge=${pull.merge_commit_sha}\n`);
}

async function rebuild() {
  for (const pull of await all("pulls?state=open&base=main")) {
    if (pull.head.repo?.full_name !== REPO) continue;
    const body = JSON.stringify({ ref: "main", inputs: { pr: String(pull.number) } });
    await api("actions/workflows/preview.yml/dispatches", { method: "POST", body });
  }
}

async function collect(dist) {
  const { id: repository } = await (await api("")).json();
  const pulls = (await all("pulls?state=open")).filter((pull) => pull.head.repo?.id === repository);
  // Only builds of this repository's own branches: anybody can upload an artifact of any name from a fork.
  const builds = (await all("actions/artifacts", "artifacts"))
    .filter((artifact) => !artifact.expired && artifact.workflow_run?.head_repository_id === repository)
    .sort((a, b) => b.id - a.id);
  const collected = [];
  let size = 0;
  for (const pull of pulls) {
    const prefix = `preview-${pull.number}-`;
    const build = builds.find((artifact) => artifact.name.startsWith(prefix));
    if (!build) continue;
    const folder = join(dist, baseOf(pull.number));
    try {
      if ((size += build.size_in_bytes) > LIMIT) throw new Error("no room left on the site");
      const zip = join(process.env.RUNNER_TEMP, `${build.id}.zip`);
      writeFileSync(zip, Buffer.from(await (await api(`actions/artifacts/${build.id}/zip`)).arrayBuffer()));
      mkdirSync(folder, { recursive: true });
      execFileSync("unzip", ["-q", zip, "-d", folder]);
      const [sha, main] = build.name.slice(prefix.length).split("-");
      collected.push({ number: pull.number, sha, main, build: build.id, pages: pagesIn(folder) });
      console.log(`Pull request ${pull.number}: ${build.name}`);
    } catch (error) {
      // A broken preview must never keep the real site from going online.
      rmSync(folder, { recursive: true, force: true });
      console.log(`::warning::No preview for pull request ${pull.number}: ${error.message}`);
      await show("failed", pull).catch((e) => console.log(`::warning::${e.message}`));
    }
  }
  writeFileSync(join(process.env.RUNNER_TEMP, COLLECTED), JSON.stringify(collected));
}

async function announce(state) {
  const list = join(process.env.RUNNER_TEMP, COLLECTED);
  if (!existsSync(list)) return;
  for (const { number, sha, main, build, pages } of JSON.parse(readFileSync(list, "utf8"))) {
    try {
      const pull = await (await api(`pulls/${number}`)).json();
      // A newer commit is being built: its own run reports. Nothing new: leave the description alone.
      if (pull.state !== "open" || pull.head.sha !== sha) continue;
      if (pull.body?.includes("/preview/conflict.svg")) continue;
      // Publishing failed: previews that were online before still are.
      if (state === "failed" && !pull.body?.includes("/preview/building.svg")) continue;
      if (pull.body?.includes(`/preview/${state}.svg`) && pull.body.includes(`?v=${build}`)) continue;
      const files = (await all(`pulls/${number}/files`)).map((file) => file.filename);
      await show(state, pull, { main, build, pages: order(pages, files) });
    } catch (error) {
      console.log(`::warning::Pull request ${number}: ${error.message}`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "prepare") await prepare(...args);
  else if (command === "rebuild") await rebuild();
  else if (command === "rebase") rebase(...args);
  else if (command === "status") await show(args[1], await (await api(`pulls/${args[0]}`)).json());
  else if (command === "collect") await collect(...args);
  else if (command === "announce") await announce(...args);
  else throw new Error(`Unknown command: ${command}`);
}
