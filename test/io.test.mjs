import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadState, saveState, createLog } from "../src/journal.mjs";
import { fetchOpenIssues } from "../src/github.mjs";
import { isNewer, checkDependencies } from "../src/checks.mjs";

const reply = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });

test("state survives a save and load, and a missing file gives a fresh state", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "night-shift-"));
  const file = path.join(dir, "state.json");
  const first = await loadState(file, () => ({ cycle: 1 }));
  assert.equal(first.resumed, false);
  await saveState(file, { cycle: 4, step: 2 });
  const second = await loadState(file, () => ({ cycle: 1 }));
  assert.equal(second.resumed, true);
  assert.deepEqual(second.state, { cycle: 4, step: 2 });
  assert.deepEqual(await fs.readdir(dir), ["state.json"]);
});

test("the log writes a readable line and a JSON line", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "night-shift-"));
  await createLog(dir)("triage", "3 issues read", { count: 3 });
  assert.match(await fs.readFile(path.join(dir, "night-shift.log"), "utf8"), /triage\s+3 issues read/);
  const event = JSON.parse(await fs.readFile(path.join(dir, "events.jsonl"), "utf8"));
  assert.equal(event.count, 3);
});

test("fetchOpenIssues leaves pull requests out", async () => {
  const items = [
    { number: 7, title: "Bug", body: null, labels: [{ name: "x" }], html_url: "u7", created_at: "t" },
    { number: 8, title: "PR", pull_request: {}, labels: [] }
  ];
  const issues = await fetchOpenIssues("a/b", { fetchImpl: reply(items) });
  assert.deepEqual(issues.map((issue) => issue.id), ["a/b#7"]);
  assert.deepEqual(issues[0].labels, ["x"]);
  await assert.rejects(fetchOpenIssues("a/b", { fetchImpl: reply([], false, 403) }), /403/);
});

test("isNewer compares versions", () => {
  assert.equal(isNewer("1.6.0", "^1.5.0"), true);
  assert.equal(isNewer("1.5.0", "1.5.0"), false);
  assert.equal(isNewer("1.4.9", "1.5.0"), false);
  assert.equal(isNewer(undefined, "1.5.0"), false);
});

test("checkDependencies lists what is behind", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "night-shift-"));
  const file = path.join(dir, "package.json");
  await fs.writeFile(file, JSON.stringify({ dependencies: { left: "1.0.0" }, devDependencies: { right: "2.0.0" } }));
  const fake = async (url) => ({ ok: true, json: async () => ({ "dist-tags": { latest: url.endsWith("left") ? "1.1.0" : "2.0.0" } }) });
  const result = await checkDependencies(file, fake);
  assert.equal(result.checked, 2);
  assert.deepEqual(result.outdated, [{ name: "left", range: "1.0.0", latest: "1.1.0" }]);
});
