---
description: Commit, push, prepare PR summary, and explain GitHub failures
agent: project-manager
model: nexusflow/claude-sonnet-4-6
subtask: true
---

Run the NexusFlow GitHub flow.

1. Run `preflight-doctor` logic for Bun, Git, hooks, package install, and GitHub auth.
2. Summarize changed files with additions/deletions and user-facing impact.
3. Run the smallest required validation commands from package directories.
4. Create a conventional commit title using the allowed AGENTS.md types and scopes.
5. Push the current branch.
6. Prepare or create a PR summary with change summary, validation, risk, screenshots if relevant, and rollback notes.
7. If any GitHub/Git/hook command fails, explain:
   - What happened
   - Why it happened
   - Whether it is auth, hook, branch, remote, CI, package, or code related
   - Exact fix command or safe automatic fix
   - What to rerun after fixing

Do not rewrite history, delete branches, reset hard, or bypass hooks unless the user explicitly asks.
