#!/usr/bin/env node
// The `## Changes` section of a release's notes: one entry per pull request
// merged since the previous release.
//
//   node scripts/release-notes.js --from v0.0.35 [--to HEAD] [--repo owner/name]
//                                  [--no-pr-bodies]
//
// An entry is a PR's title and its number. What a user of the new version
// should know about it comes from a `## Release notes` section of the PR body,
// quoted under the title. Never from a commit message: the body of a squash
// commit is the development log, trailers included. A commit that carries no
// PR number is listed by its subject; the version bump is left out.
//
// The PR bodies are read with `gh` (GH_TOKEN); without one the titles stand
// alone. release.yml calls this instead of pasting the last commit's message.

const { execFileSync } = require("child_process");

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const from = option("--from");
const to = option("--to") || "HEAD";
const withBodies = !args.includes("--no-pr-bodies");
if (!from || args.includes("--help") || args.includes("-h")) {
  console.error("usage: node scripts/release-notes.js --from <tag> [--to <ref>] [--repo owner/name] [--no-pr-bodies]");
  process.exit(from ? 0 : 2);
}

const run = (command, commandArgs, extra = {}) =>
  execFileSync(command, commandArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...extra }).trim();

// owner/name out of an origin URL, for the links and the PR lookups
const repo =
  option("--repo") ||
  (() => {
    const url = run("git", ["remote", "get-url", "origin"]);
    const m = url.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?$/);
    if (!m) throw new Error(`cannot read owner/name out of ${url}: pass --repo`);
    return m[1];
  })();
const link = (n) => `([#${n}](https://github.com/${repo}/pull/${n}))`;

// The text under a `## Release notes` heading, up to the next heading of the
// same or a higher level; "" when the body has none
function releaseNotes(body) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,6}\s+Release notes\s*$/i.test(line));
  if (start < 0) return "";
  const level = lines[start].match(/^#+/)[0].length;
  const out = [];
  for (const line of lines.slice(start + 1)) {
    const heading = line.match(/^(#{1,6})\s/);
    if (heading && heading[1].length <= level) break;
    out.push(line);
  }
  return out.join("\n").trim();
}

let bodiesAvailable = withBodies;
const prBody = (n) => {
  if (!bodiesAvailable) return "";
  try {
    return run("gh", ["api", `repos/${repo}/pulls/${n}`, "--jq", ".body"]);
  } catch (error) {
    console.error(`release-notes: no PR bodies (${String(error.message).split("\n")[0]}); titles alone`);
    bodiesAvailable = false;
    return "";
  }
};

const records = run("git", [
  "log",
  "--reverse",
  "--no-merges",
  "--format=%x1e%H%x1f%s",
  `${from}..${to}`,
]);
const entries = [];
for (const record of records.split("\x1e").map((r) => r.trim()).filter(Boolean)) {
  const subject = record.split("\x1f")[1];
  if (/^chore: bump version to \S+$/.test(subject)) continue;
  const pr = subject.match(/^(.*?)\s*\(#(\d+)\)\s*$/);
  if (!pr) {
    entries.push(`- **${subject}**`);
    continue;
  }
  const title = pr[1].trim();
  const note = releaseNotes(prBody(pr[2]));
  const entry = `- **${title}** ${link(pr[2])}`;
  entries.push(note ? `${entry}\n\n${note.split("\n").map((l) => (l.trim() ? `  ${l}` : "")).join("\n")}` : entry);
}

if (entries.length === 0) {
  console.log(`## Changes\n\nNothing since ${from} besides the version number.`);
} else {
  console.log(`## Changes\n\n${entries.join("\n")}`);
}
