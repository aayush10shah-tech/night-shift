# night-shift

A small crew of AI agents that does a maintainer's dull overnight chores and leaves a report for the morning.

Every 15 minutes, for a shift of about 6 hours, the crew:

1. **fetch**: reads the newest open issues of the repositories it watches (public GitHub API, read only, no token);
2. **triage**: the *Triager* agent proposes a label (bug, feature, docs, question, needs-repro, chore), a priority and a one-line reason for each issue it has not seen;
3. **dedupe**: plain code shortlists earlier issues with similar titles, and the *Duplicate checker* agent says whether one of them is the same problem;
4. **deps**: asks the npm registry whether this project's dependencies are behind;
5. **tests**: runs this project's own test suite;
6. **note**: records the cycle.

When the shift ends, the *Reporter* agent writes the opening paragraph of `runs/morning-report.md`; the rest of the report (counts, restarts, the triage sheet) is computed, not written by a model.

The agents are [Omega](https://github.com/future-agi/omega) agents (`agent` and `runAgent` from `@future-agi/omega-sdk`) running on a local model through Ollama (`ollama:qwen3.5:4b` by default). Nothing leaves the machine except the read-only GitHub and npm requests.

## Pull the plug

Every finished step, and every triaged issue, is saved to `runs/state.json` before the next one starts (written to a temporary file, flushed, then renamed). Kill the process at any moment and start it again: it reads the state, logs `picked up again from cycle N, step K of 6`, and carries on with the same deadline. Issues already on the sheet are never triaged twice.

## Run it

```sh
npm install
ollama pull qwen3.5:4b
npm start            # runs/night-shift.log, runs/events.jsonl, runs/state.json
npm test
```

Settings, all optional: `NIGHT_SHIFT_REPOS` (comma-separated `owner/repo`, default this repo, `tirioncode/tirion` and `ollama/ollama`), `NIGHT_SHIFT_HOURS` (default 6.25), `NIGHT_SHIFT_CYCLE_MINUTES` (default 15), `NIGHT_SHIFT_MODEL` (default `ollama:qwen3.5:4b`), `NIGHT_SHIFT_RUNS` (output folder, default `runs`).

## Limits

- It proposes labels; it does not apply them, comment, or close anything. A person reads the sheet.
- A 4B local model mislabels some issues. The parser accepts only the six labels and only duplicate ids it was shown, so a confused answer is dropped and retried next cycle, not written down.
- Unauthenticated GitHub requests are limited to 60 an hour; the crew makes about 12.
- The Omega SDK states Node 22.18 or later. This project uses only its plain agent API and was run on Node 20.12; Omega's governed sandbox did not run on Windows here, so it is not used.
- If the computer sleeps, the shift sleeps too; the log shows the gap.

## AI statement

This project was made by Aayush Shah with the assistance of Claude Code. Claude was used to propose the idea, write the code and test features, and draft the write-up, slides and demo video. Inside the project, the agents run on a local Qwen 3.5 4B model through Ollama, orchestrated with Omega.

## License

MIT
