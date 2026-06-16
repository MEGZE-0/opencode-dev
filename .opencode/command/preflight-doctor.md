---
description: Check local task readiness before a big NexusFlow run
agent: project-manager
model: nexusflow/claude-sonnet-4-6
subtask: true
---

Run a Preflight Doctor pass before starting major work.

1. Check Bun availability and version.
2. Check Git repository state, current branch, remotes, and whether the worktree has unrelated dirty changes.
3. Check GitHub readiness: remote URL, auth/token availability when needed, and likely push/PR blockers.
4. Check local hooks: Husky/pre-commit/pre-push, local `node_modules/.bin`, and whether hook commands can resolve.
5. Check package install health: lockfile, package manager, and package directory for the requested task.
6. Check model/provider readiness from the selected session context.
7. Check disk/file access in the active worktree.
8. Check terminal health by identifying the smallest safe command to run from the correct package directory.
9. Return a compact report: Pass, Warning, Blocked, exact fix command, and whether to proceed.

Do not make destructive changes. Fix only safe environment issues, and ask before changing credentials, remotes, branches, or hooks.
