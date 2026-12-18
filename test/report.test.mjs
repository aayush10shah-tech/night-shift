import test from "node:test";
import assert from "node:assert/strict";
import { renderReport, shiftFacts, factsAsText } from "../src/report.mjs";

const state = {
  model: "ollama:test",
  startedAt: "2026-12-18T00:00:00.000Z",
  endedAt: "2026-12-18T06:30:00.000Z",
  restarts: [{ at: "2026-12-18T00:10:00.000Z", cycle: 1, step: 2 }],
  cycleLog: [{ cycle: 1, outdated: [], tests: { ok: true, pass: 12, fail: 0 } }],
  sheet: {
    "a/b#2": { id: "a/b#2", url: "u2", title: "Typo | in docs", label: "docs", priority: "low", reason: "Spelling." },
    "a/b#1": { id: "a/b#1", url: "u1", title: "Crash", label: "bug", priority: "high", reason: "Stack trace.", duplicateOf: null }
  }
};

test("facts are counted from the state", () => {
  const facts = shiftFacts(state);
  assert.equal(facts.hours, "6.5");
  assert.equal(facts.triaged, 2);
  assert.equal(facts.high, 1);
  assert.equal(facts.restarts, 1);
  assert.match(factsAsText(facts), /12 passed, 0 failed/);
});

test("the report puts high priority first, escapes pipes and marks the agent's paragraph", () => {
  const report = renderReport(state, "Look at the crash first.");
  assert.ok(report.indexOf("a/b#1") < report.indexOf("a/b#2"));
  assert.match(report, /Typo \\\| in docs/);
  assert.match(report, /written by the reporter agent/);
  assert.match(report, /picked up again at cycle 1, step 3/);
});

test("the report still stands when the reporter is silent", () => {
  assert.match(renderReport(state, null), /did not answer/);
});
