# Night Shift: rules for anyone (or anything) writing code here

Night Shift is a crew of Omega agents that looks after one small repository overnight. It reads the signals (new GitHub issues, SonarQube issues, outdated packages, failing tests), picks one job at a time, hands every code change to Tirion, checks the result, and leaves a morning report. It never merges anything by itself.

- JavaScript ES modules, Node 20.12 or later, double quotes, two-space indent. No TypeScript and no new dependencies: only `@future-agi/omega-core` and `@future-agi/omega-sdk`.
- Small functions with one job each. Keep cognitive complexity low: no function longer than about 40 lines, no nesting deeper than three.
- Use `node:` imports for built-in modules, for example `import fs from "node:fs/promises"`.
- Do not write regular expressions that can backtrack. Prefer `indexOf`, `slice`, `split`.
- Anything that talks to the network, a clock, a process or a model takes it as a parameter with a default, so tests can pass a fake. Tests never use the network or a real model.
- Tests use `node:test` and `node:assert/strict`, live in `test/`, and are named like the file they test. They make temporary folders with `fs.mkdtemp` and remove them.
- Errors say what happened in plain words. Never swallow an error silently.
- One short comment above each exported function saying what it is for. No banner comments.
- Finish by running `node --test`. Everything must pass. Do not commit and do not touch files you were not asked to change.
