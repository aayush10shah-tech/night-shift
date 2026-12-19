// The crew: three Omega agents on a local Ollama model, plus the plain code that checks their answers.
import { agent, runAgent } from "@future-agi/omega-sdk";

export const MODEL = process.env.NIGHT_SHIFT_MODEL ?? "ollama:qwen3.5:4b";
export const LABELS = ["bug", "feature", "docs", "question", "needs-repro", "chore"];
const PRIORITIES = ["high", "normal", "low"];
const MODEL_TIMEOUT_MS = 600_000;

const triager = agent({
  id: "triager",
  name: "Triager",
  model: MODEL,
  temperature: 0,
  tools: [],
  instructions: [
    "You sort new GitHub issues for a busy maintainer.",
    'Answer with one JSON object and nothing else: {"label": "...", "priority": "...", "reason": "..."}.',
    `label is one of: ${LABELS.join(", ")}. Use needs-repro for a bug report with no steps to reproduce it.`,
    "priority is high only for crashes, data loss or security problems; low for wishes and typos; otherwise normal.",
    "reason is one short plain sentence a maintainer can check against the issue."
  ].join("\n")
});

const deduper = agent({
  id: "deduper",
  name: "Duplicate checker",
  model: MODEL,
  temperature: 0,
  tools: [],
  instructions: [
    "You decide whether a new GitHub issue reports the same problem as an earlier one.",
    'Answer with one JSON object and nothing else: {"duplicateOf": "<id of the earlier issue>"} or {"duplicateOf": null}.',
    "Say null unless both clearly describe the same problem. Sharing a topic is not enough."
  ].join("\n")
});

const reporter = agent({
  id: "reporter",
  name: "Reporter",
  model: MODEL,
  temperature: 0.2,
  tools: [],
  instructions: [
    "You write the opening of a morning report for a developer who slept while the night shift worked.",
    "Write three plain sentences: what needs a person first, what was routine, and anything that went wrong.",
    "No headings, no lists, no praise, no numbers you were not given."
  ].join("\n")
});

async function ask(member, prompt) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("the model did not answer in time")), MODEL_TIMEOUT_MS);
  });
  try {
    const output = await Promise.race([runAgent(member, prompt), timeout]);
    return String(output.content ?? "");
  } finally {
    clearTimeout(timer);
  }
}

function firstJsonObject(text) {
  const str = text ?? "";
  const start = str.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < str.length; i += 1) {
    if (str[i] === "{") depth += 1;
    else if (str[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(str.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Accept a triage answer only when its label is one we offer. */
export function parseVerdict(text) {
  const raw = firstJsonObject(text);
  if (!raw || !LABELS.includes(raw.label)) return null;
  return {
    label: raw.label,
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : "normal",
    reason: String(raw.reason ?? "").replaceAll(/\s+/g, " ").trim().slice(0, 200)
  };
}

/** Accept a duplicate claim only when it names one of the candidates we showed. */
export function parseDuplicate(text, allowedIds) {
  const raw = firstJsonObject(text);
  const claim = raw?.duplicateOf;
  return typeof claim === "string" && allowedIds.includes(claim) ? claim : null;
}

function words(text) {
  return new Set(String(text).toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
}

/** Share of words two titles have in common (0 to 1). */
export function overlap(a, b) {
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

/** Earlier issues whose titles are close enough to be worth a model's time. */
export function candidates(issue, earlier, minimum = 0.3, limit = 5) {
  return earlier
    .map((entry) => ({ entry, score: overlap(issue.title, entry.title) }))
    .filter(({ score }) => score >= minimum)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

export async function triageIssue(issue) {
  const prompt = `Issue ${issue.id}\nTitle: ${issue.title}\nExisting labels: ${issue.labels.join(", ") || "none"}\n\n${issue.body}`;
  const verdict = parseVerdict(await ask(triager, prompt));
  if (!verdict) throw new Error("the triager's answer was not a usable label");
  return verdict;
}

export async function checkDuplicate(issue, pool) {
  const list = pool.map((entry) => `${entry.id}: ${entry.title}`).join("\n");
  const prompt = `New issue ${issue.id}: ${issue.title}\n\nEarlier issues:\n${list}`;
  return parseDuplicate(await ask(deduper, prompt), pool.map((entry) => entry.id));
}

export async function writeSummary(facts) {
  return (await ask(reporter, `Facts from tonight's shift:\n${facts}`)).trim();
}
