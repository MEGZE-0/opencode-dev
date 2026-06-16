---
name: electron-ipc
title: Electron IPC
version: 1.0.0
last-updated: 2026-06-15
description: Use when editing Electron main/preload/renderer IPC, BrowserWindow state, desktop pet windows, file dialogs, shell integration, or desktop security boundaries.
applies-to: ["devops-specialist", "devops-engineer", "security-specialist", "frontend-engineer", "nodejs-specialist", "coder", "tester"]
---

# Electron IPC

Use this skill when changing `packages/desktop/src/main/*`, `packages/desktop/src/preload/*`, or Electron-facing renderer code.

## IPC Contract

- Keep channel names stable and typed in preload types.
- Validate every renderer-provided value in the main process before using it.
- For untrusted inputs, accept only finite numbers, known enum strings, or structured objects that pass guards.
- Prefer `ipcMain.handle`/`ipcRenderer.invoke` for request-response and `ipcMain.on`/`ipcRenderer.send` for fire-and-forget events.
- Never expose Node primitives directly through preload.
- Do not pass raw user strings to shell commands.

## Window Safety

- Clamp window positions and sizes against display work areas.
- Treat transparent always-on-top windows as input-sensitive: test click-through, focus, and mouse-event forwarding.
- Guard against destroyed BrowserWindows before calling methods.
- Keep resize/move loops throttled with `requestAnimationFrame` or debounce.

## Logging

- Log actionable failures in main process.
- Suppress known Chromium noise only when the message is exact and non-actionable.
- Keep renderer logs clean; noisy expected warnings should not look like app crashes.

## Validation

- Run `bun typecheck` from `packages/desktop`.
- For user-facing window behavior, run `bun run build` from `packages/desktop`.
- Check latest logs under `%APPDATA%/ai.opencode.desktop.dev/logs`.

## Sources

- Electron IPC docs describe main/renderer communication through developer-defined channels.
- Local source of truth: `packages/desktop/src/preload/index.ts`, `packages/desktop/src/preload/types.ts`, `packages/desktop/src/main/ipc.ts`, `packages/desktop/src/main/windows.ts`.
