---
description: Review completed work for bugs, risks, validation, and polish
agent: quality-director
model: nexusflow/claude-opus-4-7
subtask: true
---

Run the NexusFlow Quality Gate.

1. Inspect changed files and summarize the actual user-facing behavior change.
2. Prioritize findings first: bugs, regressions, missing requirements, missed edge cases, security risks, performance risks, and accessibility risks.
3. Verify the relevant validation commands were run from package directories. If not, name the smallest command that should run next.
4. Check whether the implementation matches AGENTS.md, prompt.md, and local style rules.
5. Check whether generated files, build artifacts, or unrelated edits slipped in.
6. Confirm GitHub readiness when the task includes commit, push, PR, release, CI, or issue work.
7. Return: findings, blocking fixes, non-blocking polish, validation status, residual risk, and final ship/no-ship recommendation.

If there are no findings, say so clearly and still mention remaining risk or test gaps.
