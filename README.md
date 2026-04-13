# pi-self-agent-poc

Pi extension for **delegated agent orchestration** with blocking specialist agents and a polished live overlay.

## What it does

- adds `run_delegated_agents` as an LLM-callable tool
- launches one or more child `pi` processes in read-only mode
- blocks until delegated agents complete
- stores run state under `.pi/delegated-agents/`
- shows a delegated-agents widget above the editor
- adds a Claude/OpenCode/Codex-inspired overlay via `/delegated-agents-overlay` or `Ctrl+Shift+B`
- intercepts natural language like "spawn an agent" and routes it to the `spawn-agent` skill

## Included agents

- `general-explorer` → Repo Scout
- `frontend-agent` → Frontend Agent
- `backend-agent` → Backend Agent
- `infra-agent` → Infra Agent
- `planner-agent` → Planner
- `reviewer-agent` → Reviewer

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

## Commands

- `/delegated-agents-overlay`
- `/delegated-agents-jobs`
- `/run-agent <agent> <task>`

## Example

```txt
Run a frontend agent and backend agent on this repo and wait for the results.
```

Or directly via tool semantics:

```txt
Use run_delegated_agents with frontend-agent and backend-agent in parallel.
```

## Notes

- child runs use `pi -p --no-extensions --no-skills --tools read,bash,grep,find,ls`
- results are expected as structured JSON and aggregated by the parent extension
- background fire-and-forget is no longer the primary UX; blocking delegated execution is
