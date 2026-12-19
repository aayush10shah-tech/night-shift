// The two checks that need no model: are the dependencies current, and do the tests pass.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";

function parseVersion(text) {
  const str = String(text ?? "");
  const parts = str.split(".");
  if (parts.length < 3) return null;
  const nums = parts.slice(0, 3).map((p) => Number(p.replace(/^[^\d]*/, "")));
  if (nums.some(Number.isNaN)) return null;
  return nums;
}

/** True when `latest` is a higher version than the one the range pins. */
export function isNewer(latest, range) {
  const a = parseVersion(latest);
  const b = parseVersion(range);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

/** Ask the npm registry for each dependency's latest version. */
export async function checkDependencies(packageFile, fetchImpl = fetch) {
  const pkg = JSON.parse(await fs.readFile(packageFile, "utf8"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const outdated = [];
  const unreadable = [];
  for (const [name, range] of Object.entries(deps)) {
    const response = await fetchImpl(`https://registry.npmjs.org/${name.replace("/", "%2F")}`, {
      headers: { accept: "application/vnd.npm.install-v1+json" }
    });
    if (!response.ok) {
      unreadable.push(name);
      continue;
    }
    const latest = (await response.json())["dist-tags"]?.latest;
    if (isNewer(latest, range)) outdated.push({ name, range, latest });
  }
  return { checked: Object.keys(deps).length, outdated, unreadable };
}

/** Run the project's own test suite with the same Node that runs the shift. */
export function runTests(cwd, timeoutMs = 300_000) {
  return new Promise((resolve) => {
    execFile(process.execPath, ["--test"], { cwd, timeout: timeoutMs }, (error, stdout) => {
      const pass = Number(/# pass (\d+)/.exec(stdout)?.[1] ?? 0);
      const fail = Number(/# fail (\d+)/.exec(stdout)?.[1] ?? 0);
      resolve({ ok: !error && fail === 0, pass, fail });
    });
  });
}
