---
name: nexusflow-orchestration
title: NexusFlow orchestration
version: 1.0.0
last-updated: 2026-06-15
description: Use when fixing NexusFlow project-manager, planner, reporter, task routing, subagents, background jobs, auto routing, or parallel specialist flows.
applies-to: ["project-manager", "planner", "reporter", "quality-director", "prompt-engineer", "coder", "tester"]
---

# NexusFlow Orchestration

Use this skill before changing `.opencode/agent/*`, `.opencode/command/*`, `packages/nexusflow/src/agent/*`, `packages/nexusflow/src/tool/task.ts`, `packages/nexusflow/src/session/prompt.ts`, or any subagent/parallel routing behavior.

## Routing Rules

- Prefer `project-manager` for complex multi-domain work; use `planner` for plan-only work and `reporter` for aggregation.
- Automatic routing must create scoped `subtask` parts or `task` tool calls, not just prose that asks the model to remember to delegate.
- If background subagents are not enabled, route specialists as foreground subtasks so the parent waits for their results.
- Use background only when the subtask is independent and the parent can continue without the result.
- Keep GitHub routing narrow: route to GitHub specialists for Actions, PRs, issues, labels, releases, CODEOWNERS, and GitHub API work, not for paths containing `github`.
- Avoid generalists when an available named specialist matches the domain.

## Parallel Flow Checklist

- Identify independent tracks and assign one specialist per track.
- Pass each specialist only the scoped brief, relevant files, constraints, and expected output.
- Include the same model reference when the parent already selected a model.
- Preserve dependency order: run dependent tasks after their prerequisite result.
- Route conflicting specialist outputs to `reporter` instead of silently choosing one.
- If a subagent fails, retry once with a narrower prompt before reporting a blocker.

## Task Tool Safety

- Never pass raw shell text through the task tool.
- Validate `subagent_type` against available agents.
- Ensure parent and subagent permissions include exactly the tools needed.
- Use `todowrite` only when the specialist owns execution tracking.
- On background failure, inject a clean summary or log structured metadata; do not leak raw internal error XML into user-visible output.

## Validation

- Add or update scheduler tests for any routing change.
- Add task-tool tests for permission, cancellation, background completion, and failure behavior.
- Run `bun test` from `packages/nexusflow` for targeted tests and `bun typecheck` from the package directory.

## Sources

- Local source of truth: `packages/nexusflow/src/agent/scheduler.ts`, `packages/nexusflow/src/tool/task.ts`, `packages/nexusflow/src/session/prompt.ts`.
- AI SDK tool-calling behavior follows the official AI SDK tool model: tools are explicit callable objects with descriptions and typed inputs.
