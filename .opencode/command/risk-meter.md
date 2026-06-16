---
description: Score current changes for release risk and rollback readiness
agent: quality-director
model: nexusflow/claude-opus-4-7
subtask: true
---

Create a release risk meter for the current work.

1. Score the change as Low, Medium, or High risk.
2. Explain affected surfaces, changed files, user workflows, data paths, and integration points.
3. Identify missing tests, missing typechecks, missing builds, and manual QA gaps.
4. Identify security, performance, accessibility, compatibility, and deployment risks.
5. Provide a rollback plan and the files or commands involved.
6. List the exact validation required before shipping.
7. Return a final recommendation: ship, ship with warnings, or block.
