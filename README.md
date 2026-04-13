# pi-delegated-agents

A Pi extension for **blocking delegated agent orchestration**.

It lets Pi route natural-language requests like “spawn an agent”, “run a frontend agent”, or “have backend and infra agents inspect this” into one or more specialist child agents, show live status in a side panel, and wait for results in the same turn.

## Features

- blocking delegated execution by default
- one or more specialist agents in parallel or sequential mode
- natural-language routing through the `spawn-agent` skill
- live delegated-agents panel with per-agent status rows
- per-agent inspector view with live output tail
- read-only child agent execution
- file-based status and result transport under `.pi/delegated-agents/`
- tools for explicit orchestration:
  - `run_delegated_agents`
  - `infer_and_run_delegated_agents`

## Included agents

- `general-explorer` → Repo Scout
- `frontend-agent` → Frontend Agent
- `backend-agent` → Backend Agent
- `infra-agent` → Infra Agent
- `planner-agent` → Planner
- `reviewer-agent` → Reviewer

## Commands

- `/delegated-agents-overlay`
- `/delegated-agents-jobs`
- `/run-agent <agent> <task>`

## Shortcuts

- `Ctrl+Shift+B` — toggle delegated agents panel
- `Ctrl+Shift+X` — cancel running delegated agents for the current session

## Natural language examples

```txt
Spawn an agent to inspect this repo.
Run a frontend agent and backend agent on this architecture plan.
Have an infra agent inspect the deployment setup.
```

## Installation

Install it like a normal local Pi extension package.

```bash
mkdir -p ~/.pi/agent/extensions ~/.pi/agent/skills
ln -sfn ~/projects/pi-delegated-agents/extensions/pi-delegated-agents ~/.pi/agent/extensions/pi-delegated-agents
ln -sfn ~/projects/pi-delegated-agents/skills/spawn-agent ~/.pi/agent/skills/spawn-agent
```

Then run `/reload` inside Pi.

## Files written

```txt
.pi/delegated-agents/
  runs/<run-id>/
    orchestrator.json
    status.json
    result.json
    child-0/
      status.json
      output.log
      result.json
```

## Development

```bash
npm install
npm run check
```

## Notes

- child runs use Pi in read-only mode with `read,bash,grep,find,ls`
- child progress is surfaced through Pi JSON event-stream parsing and log tailing
- this project is focused on delegated orchestration UX, not fire-and-forget background jobs

## License

MIT
