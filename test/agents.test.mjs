import test from "node:test";
import assert from "node:assert/strict";
import { parseVerdict, parseDuplicate, overlap, candidates } from "../src/agents.mjs";

test("parseVerdict keeps a valid answer and trims the reason", () => {
  const verdict = parseVerdict('Sure.\n{"label":"bug","priority":"high","reason":"  Crashes   on start. "}');
  assert.deepEqual(verdict, { label: "bug", priority: "high", reason: "Crashes on start." });
});

test("parseVerdict refuses labels we do not offer and broken JSON", () => {
  assert.equal(parseVerdict('{"label":"urgent!!","priority":"high"}'), null);
  assert.equal(parseVerdict("{label: bug"), null);
  assert.equal(parseVerdict(""), null);
});

test("parseVerdict falls back to normal priority", () => {
  assert.equal(parseVerdict('{"label":"docs","priority":"whenever"}').priority, "normal");
});

test("parseDuplicate only accepts an id we showed the model", () => {
  const allowed = ["a/b#1", "a/b#2"];
  assert.equal(parseDuplicate('{"duplicateOf":"a/b#2"}', allowed), "a/b#2");
  assert.equal(parseDuplicate('{"duplicateOf":"a/b#99"}', allowed), null);
  assert.equal(parseDuplicate('{"duplicateOf":null}', allowed), null);
});

test("overlap and candidates pick close titles only", () => {
  assert.equal(overlap("", "anything"), 0);
  assert.ok(overlap("Crash when saving config file", "crash saving config") > 0.5);
  const earlier = [
    { id: "r#1", title: "Crash when saving the config file" },
    { id: "r#2", title: "Add dark theme" }
  ];
  const pool = candidates({ title: "App crash saving config file" }, earlier);
  assert.deepEqual(pool.map((entry) => entry.id), ["r#1"]);
});
