---
description: Replay how a task was solved across agents, tools, files, and validation
agent: reporter
model: nexusflow/claude-haiku-4-5
subtask: true
---

Create an Agent Replay for the current session.

1. Reconstruct the user request and final objective.
2. List each primary agent and specialist lane that participated.
3. Summarize tool calls, file reads, edits, commands, errors, retries, and validation.
4. Show files touched with why each file mattered.
5. Explain key decisions and alternatives that were rejected.
6. Capture failures and how they were recovered.
7. End with final output, remaining risks, and reusable lessons for project memory or AGENTS.md.

Keep the replay concise but complete enough that another agent could understand the path without rereading the entire chat.
