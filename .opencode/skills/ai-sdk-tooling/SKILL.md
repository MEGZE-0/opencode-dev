---
name: ai-sdk-tooling
title: AI SDK tool calling
version: 1.0.0
last-updated: 2026-06-15
description: Use when editing model loops, AI SDK tool definitions, tool schemas, structured output, streaming, agent tool permissions, or provider/tool compatibility.
applies-to: ["nodejs-specialist", "api-architect", "typescript-specialist", "prompt-engineer", "quality-director", "coder", "tester"]
---

# AI SDK Tooling

Use this skill when changing `packages/nexusflow/src/session/prompt.ts`, `packages/nexusflow/src/tool/*`, provider integration, tool schemas, or structured output.

## Tool Definition Rules

- Keep tool descriptions action-oriented and specific enough for models to call correctly.
- Use typed schemas for every tool input.
- Hide parameters from provider-facing JSON schema only when internal code sets them itself.
- Keep compatibility with providers that support parallel tool calls and providers that do not.
- If an internal synthetic part creates a tool call, validate its args with the same schema as model-generated calls.

## Execution Rules

- Separate tool planning from execution.
- Make independent tool calls parallel when the model/provider supports it, but preserve dependencies.
- On tool errors, surface concise user-facing failures and keep structured metadata for logs.
- Never allow model-supplied raw command strings to become shell commands without allowlist parsing.

## Structured Output

- Use structured-output tools only when the user requested a schema.
- Do not let structured output suppress necessary validation or tool work.
- Keep retry counts explicit and bounded.

## Validation

- Add tool tests for schema, permissions, cancellation, and failure formatting.
- Run `bun test` and `bun typecheck` from `packages/nexusflow`.

## Sources

- AI SDK documentation defines tools as callable objects with descriptions and typed parameters.
- Local source of truth: `packages/nexusflow/src/tool/registry.ts`, `packages/nexusflow/src/session/prompt.ts`.
