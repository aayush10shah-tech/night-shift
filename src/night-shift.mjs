// The shift itself: a loop of six steps per cycle until the deadline, then the morning report.
// Stop the process at any point and start it again: it reads runs/state.json and carries on.
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadState, saveState, createLog } from "./journal.mjs";
import { fetchOpenIssues } from "./github.mjs";
import { MODEL, triageIssue, checkDuplicate, candidates, writeSummary } from "./agents.mjs";
import { checkDependencies, runTests } from "./checks.mjs";
import { renderReport, shiftFacts, factsAsText } from "./report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUNS = path.join(ROOT, process.env.NIGHT_SHIFT_RUNS ?? "runs");
const STATE_FILE = path.join(RUNS, "state.json");
const HOURS = Number(process.env.NIGHT_SHIFT_HOURS ?? 6.25);
const CYCLE_MINUTES = Number(process.env.NIGHT_SHIFT_CYCLE_MINUTES ?? 15);
const REPOS = (process.env.NIGHT_SHIFT_REPOS ?? "aayush10shah-tech/night-shift,tirioncode/tirion,ollama/ollama")
  .split(",")
  .map((repo) => repo.trim())
  .filter(Boolean);
const STEPS = ["fetch", "triage", "dedupe", "deps", "tests", "note"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

function freshState() {
  const start = Date.now();
  return {
    version: 1,
    model: MODEL,
    repos: REPOS,
    startedAt: new Date(start).toISOString(),
    deadline: new Date(start + HOURS * 3_600_000).toISOString(),
    cycle: 1,
    step: 0,
    cycleStartsAt: new Date(start).toISOString(),
    inbox: [],
    current: {},
    sheet: {},
    cycleLog: [],
    restarts: [],
    finished: false
  };
}

const steps = {
  async fetch({ state, log }) {
    const inbox = [];
    for (const repo of state.repos) {
      try {
        const issues = await fetchOpenIssues(repo);
        const fresh = issues.filter((issue) => !state.sheet[issue.id]);
        inbox.push(...fresh);
        await log("triage", `${repo}: ${issues.length} open issues read, ${fresh.length} not yet triaged`);
      } catch (err) {
        await log("triage", `${repo}: could not read issues (${err.message}); trying again next cycle`);
      }
    }
    state.inbox = inbox;
  },

  async triage({ state, log, save }) {
    state.current.triaged ??= [];
    for (const issue of state.inbox) {
      if (state.sheet[issue.id]) continue;
      try {
        const verdict = await triageIssue(issue);
        const meta = { ...issue };
        delete meta.body;
        state.sheet[issue.id] = { ...meta, ...verdict, cycle: state.cycle, triagedAt: new Date().toISOString() };
        state.current.triaged.push(issue.id);
        await save();
        await log("triage", `${issue.id} -> ${verdict.label}, ${verdict.priority}: ${verdict.reason}`);
      } catch (err) {
        await log("triage", `${issue.id} skipped (${err.message}); it stays in the queue`);
      }
    }
  },

  async dedupe({ state, log, save }) {
    let flagged = 0;
    for (const id of state.current.triaged ?? []) {
      const entry = state.sheet[id];
      if (entry.dupChecked) continue;
      const earlier = Object.values(state.sheet).filter((other) => other.id !== id && other.repo === entry.repo);
      const pool = candidates(entry, earlier);
      entry.duplicateOf = pool.length ? await checkDuplicate(entry, pool).catch(() => null) : null;
      entry.dupChecked = true;
      await save();
      if (entry.duplicateOf) {
        flagged += 1;
        await log("dedupe", `${id} may duplicate ${entry.duplicateOf}`);
      }
    }
    await log("dedupe", `${(state.current.triaged ?? []).length} new issues compared, ${flagged} possible duplicates`);
  },

  async deps({ state, log }) {
    try {
      const result = await checkDependencies(path.join(ROOT, "package.json"));
      state.current.outdated = result.outdated;
      const names = result.outdated.map((dep) => `${dep.name} ${dep.range} -> ${dep.latest}`).join(", ");
      await log("deps", names ? `outdated: ${names}` : `${result.checked} packages checked, all current`);
    } catch (err) {
      await log("deps", `registry check failed (${err.message})`);
    }
  },

  async tests({ state, log }) {
    const result = await runTests(ROOT);
    state.current.tests = result;
    await log("tests", result.ok ? `${result.pass} tests passed` : `${result.fail} of ${result.pass + result.fail} tests failed`);
  },

  async note({ state, log }) {
    state.cycleLog.push({
      cycle: state.cycle,
      endedAt: new Date().toISOString(),
      triaged: (state.current.triaged ?? []).length,
      outdated: state.current.outdated ?? [],
      tests: state.current.tests ?? null
    });
    await log("system", `cycle ${state.cycle} done; ${Object.keys(state.sheet).length} issues on the sheet`);
  }
};

async function finish(ctx) {
  const { state, log, save } = ctx;
  state.endedAt = new Date().toISOString();
  const summary = await writeSummary(factsAsText(shiftFacts(state))).catch(async (err) => {
    await log("report", `reporter agent did not answer (${err.message})`);
    return null;
  });
  await fs.writeFile(path.join(RUNS, "morning-report.md"), renderReport(state, summary), "utf8");
  state.finished = true;
  await save();
  await log("report", "morning report written to runs/morning-report.md");
}

async function work(ctx) {
  const { state, log, save } = ctx;
  const deadline = Date.parse(state.deadline);
  while (Date.now() < deadline) {
    await sleep(Math.min(Date.parse(state.cycleStartsAt), deadline) - Date.now());
    if (Date.now() >= deadline) break;
    if (state.step === 0) await log("system", `cycle ${state.cycle} begins`);
    while (state.step < STEPS.length) {
      const name = STEPS[state.step];
      try {
        await steps[name](ctx);
      } catch (err) {
        await log("system", `step ${name} failed (${err.message}); moving on`);
      }
      state.step += 1;
      await save();
    }
    const next = Date.parse(state.cycleStartsAt) + CYCLE_MINUTES * 60_000;
    Object.assign(state, { cycle: state.cycle + 1, step: 0, current: {}, inbox: [] });
    state.cycleStartsAt = new Date(Math.max(next, Date.now())).toISOString();
    await save();
  }
  await finish(ctx);
}

async function main() {
  await fs.mkdir(RUNS, { recursive: true });
  const log = createLog(RUNS);
  const { state, resumed } = await loadState(STATE_FILE, freshState);
  if (state.finished) {
    await log("system", "this shift is finished; move runs/state.json away to start a new one");
    return;
  }
  const save = () => saveState(STATE_FILE, state);
  await fs.writeFile(path.join(RUNS, "night-shift.pid"), `${process.pid}\n`, "utf8");
  if (resumed) {
    state.restarts.push({ at: new Date().toISOString(), cycle: state.cycle, step: state.step });
    await log("system", `picked up again from cycle ${state.cycle}, step ${state.step + 1} of ${STEPS.length} (${STEPS[state.step]})`);
  } else {
    await log("system", `shift started on ${state.model}; repos ${state.repos.join(", ")}; ends ${state.deadline}`);
  }
  await save();
  await work({ state, log, save });
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
