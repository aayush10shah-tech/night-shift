// The shift's memory on disk. Every finished step is written before the next one starts,
// so a process killed at any moment restarts from the last step it completed.
import { promises as fs } from "node:fs";
import path from "node:path";

/** Read the saved state, or build a fresh one when none exists yet. */
export async function loadState(file, fresh) {
  try {
    return { state: JSON.parse(await fs.readFile(file, "utf8")), resumed: true };
  } catch (err) {
    if (err.code === "ENOENT") return { state: fresh(), resumed: false };
    throw err;
  }
}

/** Write to a temporary file, flush it to disk, then rename over the old state. */
export async function saveState(file, state) {
  const temporary = `${file}.${process.pid}.tmp`;
  const handle = await fs.open(temporary, "w");
  try {
    await handle.writeFile(`${JSON.stringify(state, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, file);
}

/** Append-only log: a readable line in night-shift.log and a JSON line in events.jsonl. */
export function createLog(dir) {
  const logFile = path.join(dir, "night-shift.log");
  const eventsFile = path.join(dir, "events.jsonl");
  return async function log(agentName, message, data = {}) {
    const at = new Date().toISOString();
    await fs.appendFile(logFile, `${at}  ${agentName.padEnd(8)} ${message}\n`, "utf8");
    await fs.appendFile(eventsFile, `${JSON.stringify({ at, agent: agentName, message, ...data })}\n`, "utf8");
  };
}
