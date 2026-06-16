---
name: solid-reactivity
title: Solid reactivity
version: 1.0.0
last-updated: 2026-06-15
description: Use when editing SolidJS components, stores, memos, effects, cleanup, resize observers, keyboard handlers, or session UI performance.
applies-to: ["frontend-engineer", "react-specialist", "ui-designer", "performance-specialist", "testing-frontend", "coder", "tester"]
---

# Solid Reactivity

Use this skill before changing Solid components in `packages/app/src` or desktop renderer components.

## Reactive Rules

- Use `createMemo` for derived values that are read in multiple places or expensive to recompute.
- Use `createEffect` for side effects, not pure derivation.
- Register cleanup with `onCleanup` inside the owner/effect that creates listeners, timers, observers, or animation frames.
- Avoid setting reactive state every animation frame unless the UI truly needs reactive updates; prefer direct style updates for high-frequency motion.
- Keep `Show`, `For`, and keyed blocks stable to avoid remount flicker.

## UI Stability

- Use resize observers carefully; avoid feedback loops where measuring changes layout, then layout triggers measuring again.
- Clamp scroll/size updates and schedule DOM reads/writes in animation frames when layout can shift.
- Keep pointer-event layers explicit for overlays, pets, popovers, and docks.
- For composer/session UI, preserve focus and selection after queued actions or editor remounts.

## Validation

- Run `bun typecheck` from `packages/app`.
- Add targeted tests for pure helpers and state machines.
- For visual changes, build desktop or verify with browser tooling when available.

## Sources

- Solid documentation: `onCleanup` runs when a component unmounts or a tracking scope re-executes/disposes.
- Solid documentation: `createMemo` caches derived values and avoids unnecessary recomputation when equality holds.
