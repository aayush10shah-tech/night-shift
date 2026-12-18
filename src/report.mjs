// Turns the saved state into the morning report. Everything here is counted, not written by a model,
// except the opening paragraph, which is marked as the reporter agent's.

const ORDER = { high: 0, normal: 1, low: 2 };

function cell(text) {
  return String(text ?? "").replaceAll("|", "\\|");
}

export function shiftFacts(state) {
  const entries = Object.values(state.sheet);
  const lastCycle = state.cycleLog.at(-1);
  const byLabel = {};
  for (const entry of entries) byLabel[entry.label] = (byLabel[entry.label] ?? 0) + 1;
  return {
    hours: ((Date.parse(state.endedAt ?? new Date().toISOString()) - Date.parse(state.startedAt)) / 3_600_000).toFixed(1),
    cycles: state.cycleLog.length,
    restarts: state.restarts.length,
    triaged: entries.length,
    high: entries.filter((entry) => entry.priority === "high").length,
    duplicates: entries.filter((entry) => entry.duplicateOf).length,
    byLabel,
    outdated: lastCycle?.outdated ?? [],
    tests: lastCycle?.tests ?? null
  };
}

export function factsAsText(facts) {
  const labels = Object.entries(facts.byLabel).map(([label, count]) => `${label} ${count}`).join(", ") || "none";
  const tests = facts.tests ? `${facts.tests.pass} passed, ${facts.tests.fail} failed` : "not run";
  return [
    `Shift length: ${facts.hours} hours in ${facts.cycles} cycles.`,
    `Restarts after the process was stopped: ${facts.restarts}.`,
    `Issues triaged: ${facts.triaged} (${labels}); high priority: ${facts.high}; possible duplicates: ${facts.duplicates}.`,
    `Outdated dependencies: ${facts.outdated.map((dep) => `${dep.name} ${dep.latest}`).join(", ") || "none"}.`,
    `Last test run: ${tests}.`
  ].join("\n");
}

export function renderReport(state, summary) {
  const facts = shiftFacts(state);
  const rows = Object.values(state.sheet)
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority] || a.id.localeCompare(b.id))
    .map((entry) => `| [${cell(entry.id)}](${entry.url}) | ${cell(entry.title)} | ${entry.label} | ${entry.priority} | ${entry.duplicateOf ?? ""} | ${cell(entry.reason)} |`);
  const restarts = state.restarts.map((r) => `- ${r.at}: picked up again at cycle ${r.cycle}, step ${r.step + 1}`);
  return [
    "# Morning report",
    "",
    `Shift ${state.startedAt} to ${state.endedAt ?? "(still running)"}. Model: ${state.model}.`,
    "",
    summary ? `> ${summary.replaceAll("\n", " ")}\n>\n> (written by the reporter agent from the facts below)` : "> The reporter agent did not answer; the facts below are complete.",
    "",
    "## Facts",
    "",
    factsAsText(facts),
    "",
    "## Restarts",
    "",
    restarts.length ? restarts.join("\n") : "None.",
    "",
    "## Triage sheet (proposed labels, nothing was applied)",
    "",
    "| Issue | Title | Label | Priority | Maybe duplicate of | Why |",
    "|---|---|---|---|---|---|",
    ...rows,
    ""
  ].join("\n");
}
