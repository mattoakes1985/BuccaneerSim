import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The parts of AGENTS.md's five rules that a machine can test. */
export interface PullRequest { number: number; title: string; body: string; files: string[] }

export const MAX_WAITING_FEATURES = 2;
export const MAX_BYTES: Record<string, number> = { ".ai-game/CURRENT.md": 5_120, "AGENTS.md": 8_192 };
const CLOSED_LOGS = [".ai-game/STATE.md", ".ai-game/ITERATION_LOG.csv"];
const SHARED = /^(src|public|scripts)\/|^index\.html$/;
/** Matt's agreement counts only as their own words, in quotation marks. */
const QUOTE = /["“][^"”]+["”]/;
const EMPTY = /^(|no|none|not yet|n\/a|tbc|pending|-)\.?$/i;

/** Reads one "Name: value" line, ignoring HTML comments and bold or list marks. */
export function field(body: string, name: string): string {
  const text = body.replace(/<!--[\s\S]*?-->/g, "").replace(/\r/g, "").replaceAll("’", "'");
  for (const line of text.split("\n")) {
    const plain = line.replace(/\*\*/g, "").replace(/^\s*[-*]\s+/, "").trim();
    if (plain.toLowerCase().startsWith(`${name.toLowerCase()}:`)) return plain.slice(name.length + 1).trim();
  }
  return "";
}

const isFeature = (pr: PullRequest) => /^feature$/i.test(field(pr.body, "Kind"));

/** Everything that stops this pull request merging. Only older pull requests count against it. */
export function problems(pr: PullRequest, open: PullRequest[], sizes: Record<string, number>): string[] {
  const found: string[] = [];
  const older = open.filter(other => other.number < pr.number);
  if (!/^(claude|codex)$/i.test(field(pr.body, "Agent"))) found.push('Add a line "Agent: Claude" or "Agent: Codex".');
  if (!/^(feature|fix|upkeep)$/i.test(field(pr.body, "Kind"))) {
    found.push('Add a line "Kind: feature", "Kind: fix" or "Kind: upkeep".');
  }

  if (isFeature(pr)) {
    const notice = field(pr.body, "Notice");
    if (EMPTY.test(notice) || notice === "what Matt should notice when flying it") {
      found.push('Rule 2: say what Matt should notice on the "Notice:" line.');
    }
    if (!/\[render preview\]/i.test(pr.title)) found.push("Rule 2: put [render preview] in the title so Matt can fly it before it merges.");
    if (!QUOTE.test(field(pr.body, "Flown"))) {
      found.push('Rule 2: waiting for Matt to fly it. Then quote their words and the date on the "Flown:" line.');
    }
    const waiting = older.filter(isFeature);
    if (waiting.length >= MAX_WAITING_FEATURES) {
      found.push(`Rule 2: ${waiting.map(other => `#${other.number}`).join(" and ")} are already waiting for Matt.`);
    }
  }

  const named = new Set(field(pr.body, "Shares files with").match(/\d+/g)?.map(Number));
  for (const other of older) {
    const both = pr.files.filter(file => SHARED.test(file) && other.files.includes(file));
    if (both.length && !named.has(other.number)) {
      found.push(`Rule 3: #${other.number} also changes ${both.slice(0, 3).join(", ")}. Name it on "Shares files with:", with who joins them.`);
    }
  }

  const attempt = Number(field(pr.body, "Attempt").match(/^\d+/)?.[0]);
  if (!attempt) found.push('Rule 4: give the number of tries with this method, such as "Attempt: 1".');
  else if (attempt > 2 && !QUOTE.test(field(pr.body, "Matt's yes"))) {
    found.push('Rule 4: a third try needs Matt\'s agreement, quoted on a "Matt\'s yes:" line.');
  }

  for (const file of CLOSED_LOGS) {
    if (pr.files.includes(file)) found.push(`Rule 5: ${file} is closed. Put the evidence in the pull request.`);
  }
  for (const [file, limit] of Object.entries(MAX_BYTES)) {
    if ((sizes[file] ?? 0) > limit) found.push(`Rule 5: ${file} is ${sizes[file]} bytes; the limit is ${limit}.`);
  }
  return found;
}

function api<T>(path: string): T[] {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const url = `repos/${process.env.GITHUB_REPOSITORY}/${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`;
    const batch = JSON.parse(execFileSync("gh", ["api", url], { encoding: "utf8", maxBuffer: 2 ** 26 })) as T[];
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

function main(): void {
  const number = Number(process.env.PR_NUMBER);
  const open = api<{ number: number; title: string; body: string | null }>("pulls?state=open").map(pr => ({
    number: pr.number,
    title: pr.title,
    body: pr.body ?? "",
    files: pr.number > number ? [] : api<{ filename: string }>(`pulls/${pr.number}/files`).map(file => file.filename),
  }));
  const pr = open.find(each => each.number === number);
  if (!pr) throw new Error(`Pull request ${number} is not open`);
  const sizes = Object.fromEntries(Object.keys(MAX_BYTES).map(file => [file, statSync(file).size]));
  const found = problems(pr, open, sizes);
  for (const each of found) console.log(`::error::${each}`);
  if (found.length) process.exitCode = 1;
  else console.log("The rules GitHub can check are met.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
