# night-shift

This README is being rewritten together with the code.

## How it was built

**Tirion**, Sonar's coding agent, wrote the code in `src/` and `test/`. It ran on one PC with a local model, Qwen 3.6 35B through Ollama, and worked through one work order at a time. Each commit names the Tirion session that wrote it.

Other tools, as the event's rules ask:

- **Claude Code** planned the rebuild, wrote the work orders and the checks each order had to pass, and set up the project files. It also wrote the first draft of December 17. That draft was replaced and is only in the history.
- **Omega** runs the agents. **SonarQube Cloud** checks the code.

This project was made by Aayush Shah with the assistance of Claude Code and Tirion. Claude was used to propose the idea, plan the work and draft the write-up and demo video.

## License

MIT
