---
name: spawn-agent
description: Delegate work to one or more blocking specialist agents. Use when the user says things like "spawn an agent", "spawn a sub-agent", "run a frontend agent", "have backend and infra agents inspect this", or asks to delegate scoped work and wait for the results.
---

# Spawn Agent

Use this skill when the user wants delegated agent execution rather than synchronous work in the current session.

## Intent

The goal is to launch one or more delegated self-agents that:
- explore a codebase or scoped area
- work read-only
- report back with concise structured results
- can run in parallel
- block until the results are back

## What to do

When the user asks in natural language for an agent or sub-agent, prefer the `run_delegated_agents` tool.

Examples of matching requests:
- "spawn an agent to explore this repo"
- "run a frontend agent on this plan"
- "have backend and infra agents inspect the architecture"
- "delegate this exploration work"
- "let a reviewer agent critique this design"

## Tool usage

Call `run_delegated_agents` with one or more clear, scoped tasks.

Good task shape:
- what area to inspect
- what output to produce
- any constraints like read-only, architecture summary, risks, or ownership

Example task:

```text
Review the frontend portion of this repository and return a concise architecture summary with key files, risks, and recommended next steps.
```

## Agent selection

Prefer these agent names when appropriate:
- `general-explorer`
- `frontend-agent`
- `backend-agent`
- `infra-agent`
- `planner-agent`
- `reviewer-agent`

Use parallel mode when multiple independent agents can work at the same time.

## Response style

Before waiting, briefly tell the user:
- which agent(s) you are delegating to
- what they are investigating
- that you are waiting for results now

Do not manually poll logs unless the user asks.
