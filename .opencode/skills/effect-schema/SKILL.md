---
name: effect-schema
title: Effect Schema
version: 1.0.0
last-updated: 2026-06-15
description: Use when validating unknown JSON, config, tool inputs, IPC payloads, storage data, or migrations with Effect Schema.
applies-to: ["nodejs-specialist", "database-architect", "api-architect", "typescript-specialist", "security-specialist", "coder", "tester"]
---

# Effect Schema

Use this skill for decoding unknown inputs in Effect-first code.

## Schema Rules

- Prefer Effect Schema for tool inputs, config, persisted data, and network JSON in `packages/nexusflow`.
- Decode untrusted values at boundaries with `Schema.decodeUnknownOption`, `Schema.decodeUnknownExit`, or the local repo pattern.
- Keep synchronous parsing synchronous unless it performs real effects.
- Use branded schemas for IDs and finite/non-negative schemas for numbers that must be bounded.
- Preserve detailed validation errors in logs while returning concise user-facing messages.

## Migration And Config

- Keep old persisted shapes accepted until a migration has safely rewritten them.
- Use defaults only where missing data is legitimately optional.
- Reject nonsense rather than silently accepting malformed objects.

## Validation

- Add tests for valid, legacy, and malformed inputs.
- Run `bun typecheck` and targeted package tests.

## Sources

- Effect Schema documentation describes schemas as blueprints for validating and transforming TypeScript data.
- Local source of truth: existing `Schema.*` usage in `packages/nexusflow/src/config`, `packages/nexusflow/src/session/message-v2.ts`, and `packages/nexusflow/src/tool`.
