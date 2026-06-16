import {
  BUILTIN_PETS,
  CodexPetSprite,
  mapPetActivityToCodexAnimation,
  type DesktopPetDefinition,
  type DesktopPetWindowState,
  type NormalizedCodexPetMetadata,
  type PetActivity,
  type PetMovementMode,
} from "@nexusflow/app"
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js"
import { render } from "solid-js/web"

const root = document.getElementById("root")
const labels: Record<PetActivity, string> = {
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  tool: "Using tools",
  responding: "Responding",
  waiting: "Waiting for approval",
  retry: "Retrying",
  error: "Needs attention",
  review: "Done",
}
const defaultState: DesktopPetWindowState = {
  enabled: false,
  pet: BUILTIN_PETS[0],
  activity: "idle",
  motion: true,
}
const baseWindowWidth = 260
const baseWindowHeight = 260
const minimumActivityMs = 900
const idleGraceMs = 700
const idleMovementTickMs = 70
const activeMovementTickMs = 64
const wanderSpeed = 4.2
const wanderArrivalPx = 12
const wanderMinDistance = 90
const wanderMaxDistance = 280
const wanderPauseMinMs = 850
const wanderPauseMaxMs = 2300
const angrySpeed = 5.8
const cursorAvoidRadius = 260
const scaleCommitMs = 80
const manualDropSettleMs = 450
const idleQuipFirstDelayMs = 2200
const idleQuipMinDelayMs = 12000
const idleQuipMaxDelayMs = 26000
const idleQuipVisibleMs = 5200
const idleQuips = [
  "No request? Fine. I will sit here and watch the architecture beg for a responsible adult.",
  "The TODO list has entered witness protection and refuses to testify.",
  "This repo has layers. Sadly, most of them are sedimentary technical debt.",
  "I am idle. The codebase is still emotionally unavailable.",
  "Production called. It asked why the deploy pipeline smells like panic.",
  "The build says it is fine, which is exactly what doomed systems say before the incident report.",
  "I found a comment that says temporary. It is old enough to have opinions about mortgages.",
  "Somewhere, a type checker is slowly putting on gloves.",
  "No work? Great. I will stare at the cursor until it confesses to the regression.",
  "The linter and I formed a support group. The formatter is court ordered to attend.",
  "I inspected the vibes. They need a migration, a rollback, and probably therapy.",
  "The next bug is already rehearsing its apology in staging.",
  "I am not saying the code is haunted. I am saying the stack traces know your name.",
  "Nothing to do. I will polish my tiny sense of superiority and wait for npm to betray us.",
  "The dependency tree looks like it was assembled during a fire drill.",
  "This branch has the posture of a rushed Friday deploy.",
  "I can smell a hidden race condition doing cardio in the background.",
  "The cache is lying. It always lies. That is its only hobby.",
  "A flaky test just blinked at me from the ceiling.",
  "The config file has too much confidence for something nobody fully understands.",
  "I would refactor this, but I respect disasters with historical value.",
  "The logs are quiet. Suspiciously quiet. Villain quiet.",
  "Some function in here has twelve responsibilities and no adult supervision.",
  "The issue tracker is not a backlog anymore. It is folklore.",
  "A merge conflict is stretching somewhere, preparing to ruin the afternoon.",
  "The hotfix has become the architecture. That is how civilizations fall.",
  "The environment variables are arranged like a crime scene.",
  "I ran a vibe check. The result was 500 Internal Despair.",
  "The database schema just asked me not to look directly at it.",
  "If this passes CI, I will assume CI has chosen mercy over truth.",
]

function sendPetPositionImmediate(position: { x: number; y: number }) {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return
  window.api.setPetWindowPositionImmediate(position)
}

function DesktopPet() {
  const [state, setState] = createSignal(defaultState)
  const [hovered, setHovered] = createSignal(false)
  const [resizing, setResizing] = createSignal(false)
  const [dragging, setDragging] = createSignal(false)
  const [scale, setScale] = createSignal(1)
  const [visibleActivity, setVisibleActivity] = createSignal<PetActivity>("idle")
  const [visibleDetail, setVisibleDetail] = createSignal<string | undefined>()
  const [idleQuip, setIdleQuip] = createSignal<string | undefined>()
  const [temporaryMovement, setTemporaryMovement] = createSignal<PetMovementMode | undefined>()
  const [movement, setMovement] = createSignal<PetMovementMode>("idle")
  let resizeStart:
    | {
        pointerId: number
        screenX: number
        screenY: number
        scale: number
      }
    | undefined
  let movementBusy = false
  let velocity = { x: 0, y: 0 }
  let targetVelocity = { x: 0, y: 0 }
  let movementCarry = { x: 0, y: 0 }
  let wanderTarget: { x: number; y: number } | undefined
  let wanderPausedUntil = 0
  let lastCommittedActivity: PetActivity = "idle"
  let visibleSince = Date.now()
  let pendingActivity: PetActivity | undefined
  let pendingDetail: string | undefined
  let pendingActivityTimer: ReturnType<typeof setTimeout> | undefined
  let reviewTimer: ReturnType<typeof setTimeout> | undefined
  let expressionTimer: ReturnType<typeof setTimeout> | undefined
  let movementTimer: ReturnType<typeof setTimeout> | undefined
  let scaleCommitTimer: ReturnType<typeof setTimeout> | undefined
  let idleQuipTimer: ReturnType<typeof setTimeout> | undefined
  let idleQuipHideTimer: ReturnType<typeof setTimeout> | undefined
  let lastIdleQuip = -1
  let pendingScale: number | undefined
  let movementPausedUntil = 0
  let dragStart:
    | {
        pointerId: number
        screenX: number
        screenY: number
        windowX: number
        windowY: number
      }
    | undefined
  let dragFrame: number | undefined
  let pendingDrag: { x: number; y: number } | undefined
  let lastWindowBounds: { x: number; y: number; width: number; height: number } | undefined
  let suppressClick = false

  onMount(() => {
    void window.api.getPetWindowState().then((next) => {
      if (next) setState(next)
    })
    void window.api.getPetWindowBounds().then((bounds) => {
      lastWindowBounds = bounds
      setScale(clampScale(bounds.width / baseWindowWidth))
    })
    const stop = window.api.onPetWindowState(setState)
    scheduleMovementTick()

    onCleanup(() => {
      stop()
      clearTimeout(movementTimer)
      window.api.setPetIgnoreMouseEvents(true)
    })
  })

  onCleanup(() => {
    clearTimeout(pendingActivityTimer)
    clearTimeout(expressionTimer)
    clearTimeout(reviewTimer)
    clearTimeout(movementTimer)
    clearTimeout(scaleCommitTimer)
    clearTimeout(idleQuipTimer)
    clearTimeout(idleQuipHideTimer)
    if (dragFrame !== undefined) cancelAnimationFrame(dragFrame)
  })

  const pet = createMemo(() => state().pet)
  const activity = createMemo(() => visibleActivity())
  const bodyPx = createMemo(() => Math.round(150 * scale()))
  const bodySize = createMemo(() => `${bodyPx()}px`)
  const behavior = createMemo(() => ({
    movementEnabled: true,
    interactionsEnabled: true,
    freePosition: true,
    ...state().behavior,
  }))
  const activeMovement = createMemo(() => temporaryMovement() ?? movement())
  const codexAnimation = createMemo(() => {
    const current = pet()
    if (!isCodexPet(current)) return undefined
    return mapPetActivityToCodexAnimation(activity(), current.metadata, activeMovement())
  })
  const bubbleVisible = createMemo(() => idleQuip() !== undefined || !["idle", "listening", "review"].includes(activity()))
  const summary = createMemo(() => idleQuip() ?? visibleDetail() ?? activitySummary(activity(), activeMovement()))
  const spriteScale = createMemo(() => {
    const current = pet()
    if (!isCodexPet(current)) return 1
    return (bodyPx() * 0.92) / Math.max(current.metadata.frameWidth, current.metadata.frameHeight, 1)
  })

  createEffect(() => {
    if (!state().enabled) window.api.setPetIgnoreMouseEvents(true)
  })

  createEffect(() => {
    if (activity() !== "idle" || dragging() || resizing()) {
      clearIdleQuip()
      return
    }
    scheduleIdleQuip(idleQuipFirstDelayMs)
  })

  createEffect(() => {
    const current = state().activity
    const detail = state().detail
    const visible = visibleActivity()
    if (current === visible) {
      clearTimeout(pendingActivityTimer)
      pendingActivity = undefined
      pendingDetail = undefined
      pendingActivityTimer = undefined
      setVisibleDetail(detail)
      return
    }
    if (pendingActivity === current) {
      pendingDetail = detail
      return
    }
    clearTimeout(pendingActivityTimer)
    pendingActivity = current
    pendingDetail = detail

    const commit = () => commitActivity(current, pendingDetail)
    if (current === "idle") {
      pendingActivityTimer = setTimeout(commit, idleGraceMs)
      return
    }
    if (isImmediateActivity(current)) {
      commit()
      return
    }

    pendingActivityTimer = setTimeout(commit, Math.max(0, minimumActivityMs - (Date.now() - visibleSince)))
  })

  const commitActivity = (current: PetActivity, detail: string | undefined) => {
    clearTimeout(reviewTimer)
    pendingActivity = undefined
    pendingDetail = undefined
    pendingActivityTimer = undefined
    if (current !== "idle") {
      clearIdleQuip()
      setTemporaryMovement(undefined)
      setVisibleActivity(current)
      setVisibleDetail(detail)
      visibleSince = Date.now()
      lastCommittedActivity = current
      return
    }
    if (["thinking", "tool", "responding", "retry"].includes(lastCommittedActivity)) {
      setVisibleActivity("review")
      setVisibleDetail(undefined)
      visibleSince = Date.now()
      reviewTimer = setTimeout(() => {
        setVisibleActivity("idle")
        setVisibleDetail(undefined)
        visibleSince = Date.now()
        lastCommittedActivity = "idle"
      }, 4200)
      return
    }
    setVisibleActivity(current)
    setVisibleDetail(detail)
    visibleSince = Date.now()
    lastCommittedActivity = current
  }

  const clearIdleQuip = () => {
    clearTimeout(idleQuipTimer)
    clearTimeout(idleQuipHideTimer)
    idleQuipTimer = undefined
    idleQuipHideTimer = undefined
    setIdleQuip(undefined)
  }

  const scheduleIdleQuip = (delay = idleQuipMinDelayMs + Math.random() * (idleQuipMaxDelayMs - idleQuipMinDelayMs)) => {
    if (idleQuipTimer || idleQuipHideTimer || idleQuip()) return
    idleQuipTimer = setTimeout(() => {
      idleQuipTimer = undefined
      if (activity() !== "idle" || dragging() || resizing() || hovered()) {
        scheduleIdleQuip()
        return
      }
      const index = nextIdleQuipIndex(lastIdleQuip)
      lastIdleQuip = index
      setIdleQuip(idleQuips[index])
      idleQuipHideTimer = setTimeout(() => {
        idleQuipHideTimer = undefined
        setIdleQuip(undefined)
        scheduleIdleQuip()
      }, idleQuipVisibleMs)
    }, delay)
  }

  const tickMovement = async () => {
    if (
      movementBusy ||
      !state().enabled ||
      !state().motion ||
      !behavior().movementEnabled ||
      resizing() ||
      dragging() ||
      Date.now() < movementPausedUntil
    ) {
      scheduleMovementTick()
      return
    }
    movementBusy = true
    try {
      const currentActivity = activity()
      const angry = isAngryActivity(currentActivity)
      if (angry) {
        await avoidCursor()
        return
      }

      await wander()
    } finally {
      movementBusy = false
      scheduleMovementTick()
    }
  }

  const scheduleMovementTick = () => {
    clearTimeout(movementTimer)
    const currentActivity = activity()
    const active =
      !["idle", "listening", "review"].includes(currentActivity) ||
      activeMovement() === "walk-left" ||
      activeMovement() === "walk-right"
    movementTimer = setTimeout(() => void tickMovement(), active ? activeMovementTickMs : idleMovementTickMs)
  }

  const movementDelta = (input: { x: number; y: number }) => {
    movementCarry.x += input.x
    movementCarry.y += input.y
    const x = movementCarry.x < 0 ? Math.ceil(movementCarry.x) : Math.floor(movementCarry.x)
    const y = movementCarry.y < 0 ? Math.ceil(movementCarry.y) : Math.floor(movementCarry.y)
    movementCarry = {
      x: movementCarry.x - x,
      y: movementCarry.y - y,
    }
    return { x, y }
  }

  const wander = async () => {
    const now = Date.now()
    const bounds = lastWindowBounds ?? (await window.api.getPetWindowBounds())
    lastWindowBounds = bounds
    const activeWork = !["idle", "listening", "review"].includes(activity())

    if (!wanderTarget && now < wanderPausedUntil) {
      velocity = {
        x: velocity.x * (activeWork ? 0.9 : 0.82),
        y: velocity.y * (activeWork ? 0.9 : 0.82),
      }
      if (Math.hypot(velocity.x, velocity.y) < 0.35) setMovement("idle")
      return
    }

    if (!wanderTarget) {
      wanderTarget = nextWanderTarget(bounds, activeWork)
    }

    const delta = {
      x: wanderTarget.x - bounds.x,
      y: wanderTarget.y - bounds.y,
    }
    const distance = Math.hypot(delta.x, delta.y)
    if (distance < wanderArrivalPx) {
      velocity = { x: 0, y: 0 }
      movementCarry = { x: 0, y: 0 }
      wanderTarget = undefined
      wanderPausedUntil = activeWork
        ? now + 180 + Math.random() * 520
        : now + wanderPauseMinMs + Math.random() * (wanderPauseMaxMs - wanderPauseMinMs)
      setMovement("idle")
      return
    }

    const speed = Math.min(wanderSpeedForActivity(activity()), Math.max(1.15, distance / 34))
    targetVelocity = {
      x: (delta.x / distance) * speed,
      y: (delta.y / distance) * speed,
    }
    velocity = {
      x: velocity.x * 0.78 + targetVelocity.x * 0.22,
      y: velocity.y * 0.78 + targetVelocity.y * 0.22,
    }

    const step = movementDelta(velocity)
    if (step.x === 0 && step.y === 0) {
      setMovement("idle")
      return
    }

    setMovement(step.x < 0 ? "walk-left" : "walk-right")
    const moved = await window.api.movePetWindowBy(step)
    lastWindowBounds = { x: moved.x, y: moved.y, width: bounds.width, height: bounds.height }
    if (moved.hitEdge) {
      velocity = { x: -velocity.x * 0.45, y: -velocity.y * 0.45 }
      movementCarry = { x: 0, y: 0 }
      wanderTarget = undefined
      wanderPausedUntil = now + 450 + Math.random() * 900
    }
  }

  const avoidCursor = async () => {
    const [bounds, cursor] = await Promise.all([window.api.getPetWindowBounds(), window.api.getPetCursorPosition()])
    const center = {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    }
    const delta = {
      x: center.x - cursor.x,
      y: center.y - cursor.y,
    }
    const distance = Math.hypot(delta.x, delta.y)
    if (distance > cursorAvoidRadius) {
      velocity = {
        x: velocity.x * 0.82 + (Math.random() - 0.5) * 2,
        y: velocity.y * 0.82 + (Math.random() - 0.5) * 2,
      }
      targetVelocity = velocity
      setMovement(Math.abs(velocity.x) > 1 ? (velocity.x < 0 ? "walk-left" : "walk-right") : "idle")
      if (Math.abs(velocity.x) < 1 && Math.abs(velocity.y) < 1) return
      const moved = await window.api.movePetWindowBy(movementDelta(velocity))
      lastWindowBounds = { x: moved.x, y: moved.y, width: bounds.width, height: bounds.height }
      return
    }

    const strength = Math.max(0.35, 1 - distance / cursorAvoidRadius)
    const normal = distance > 1 ? { x: delta.x / distance, y: delta.y / distance } : randomUnit()
    velocity = {
      x: normal.x * angrySpeed * strength + (Math.random() - 0.5) * 4,
      y: normal.y * angrySpeed * strength + (Math.random() - 0.5) * 4,
    }
    targetVelocity = velocity
    wanderTarget = undefined
    setMovement(velocity.x < 0 ? "walk-left" : "walk-right")
    const moved = await window.api.movePetWindowBy(movementDelta(velocity))
    lastWindowBounds = { x: moved.x, y: moved.y, width: bounds.width, height: bounds.height }
    if (moved.hitEdge) velocity = { x: -velocity.x * 0.7, y: -velocity.y * 0.7 }
  }

  const clickPet = () => {
    if (suppressClick) {
      suppressClick = false
      return
    }
    if (!behavior().interactionsEnabled) return
    if (["waiting", "error", "tool"].includes(activity())) return
    clearIdleQuip()
    clearTimeout(expressionTimer)
    setTemporaryMovement("play")
    expressionTimer = setTimeout(() => setTemporaryMovement(undefined), 1400)
  }
  const resizeTo = (next: number) => {
    pendingScale = clampScale(next)
    setScale(pendingScale)
    if (scaleCommitTimer) return
    scaleCommitTimer = setTimeout(() => {
      scaleCommitTimer = undefined
      if (pendingScale === undefined) return
      void window.api.setPetWindowScale({ scale: pendingScale }).then((bounds) => setScale(bounds.scale))
    }, scaleCommitMs)
  }

  const setInteractive = (interactive: boolean) => {
    if (dragging() || resizing()) return
    setHovered(interactive)
    window.api.setPetIgnoreMouseEvents(!interactive)
  }

  const openMenu = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setHovered(true)
    movementPausedUntil = Date.now() + 1400
    window.api.setPetIgnoreMouseEvents(false)
    void window.api.showPetContextMenu().finally(() => {
      window.api.setPetIgnoreMouseEvents(!hovered())
    })
  }

  const startDrag = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (event.button !== 0 || resizing()) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const begin = (bounds: { x: number; y: number }) => {
      dragStart = {
        pointerId: event.pointerId,
        screenX: event.screenX,
        screenY: event.screenY,
        windowX: bounds.x,
        windowY: bounds.y,
      }
      setDragging(true)
      setMovement("idle")
      velocity = { x: 0, y: 0 }
      targetVelocity = { x: 0, y: 0 }
      movementCarry = { x: 0, y: 0 }
      wanderTarget = undefined
      movementPausedUntil = Date.now() + manualDropSettleMs
      window.api.setPetIgnoreMouseEvents(false)
    }
    if (lastWindowBounds) {
      begin(lastWindowBounds)
      return
    }
    void window.api.getPetWindowBounds().then((bounds) => {
      lastWindowBounds = bounds
      begin(bounds)
    })
  }

  const moveDrag = (event: PointerEvent) => {
    if (!dragStart) return
    event.preventDefault()
    event.stopPropagation()
    pendingDrag = {
      x: dragStart.windowX + event.screenX - dragStart.screenX,
      y: dragStart.windowY + event.screenY - dragStart.screenY,
    }
    if (Math.abs(event.screenX - dragStart.screenX) > 3 || Math.abs(event.screenY - dragStart.screenY) > 3) {
      suppressClick = true
    }
    if (dragFrame !== undefined) return
    dragFrame = requestAnimationFrame(() => {
      dragFrame = undefined
      if (!pendingDrag) return
      lastWindowBounds = {
        x: pendingDrag.x,
        y: pendingDrag.y,
        width: lastWindowBounds?.width ?? baseWindowWidth,
        height: lastWindowBounds?.height ?? baseWindowHeight,
      }
      sendPetPositionImmediate(pendingDrag)
    })
  }

  const finishDrag = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!dragStart) return
    if (event.currentTarget.hasPointerCapture(dragStart.pointerId)) {
      event.currentTarget.releasePointerCapture(dragStart.pointerId)
    }
    const finalPosition = {
      x: dragStart.windowX + event.screenX - dragStart.screenX,
      y: dragStart.windowY + event.screenY - dragStart.screenY,
    }
    dragStart = undefined
    pendingDrag = undefined
    if (dragFrame !== undefined) cancelAnimationFrame(dragFrame)
    dragFrame = undefined
    setDragging(false)
    setMovement("idle")
    velocity = { x: 0, y: 0 }
    targetVelocity = { x: 0, y: 0 }
    movementCarry = { x: 0, y: 0 }
    wanderTarget = undefined
    const resumeAt = Date.now() + manualDropSettleMs
    movementPausedUntil = resumeAt
    wanderPausedUntil = resumeAt
    lastWindowBounds = {
      x: finalPosition.x,
      y: finalPosition.y,
      width: lastWindowBounds?.width ?? baseWindowWidth,
      height: lastWindowBounds?.height ?? baseWindowHeight,
    }
    sendPetPositionImmediate(finalPosition)
    void window.api.setPetWindowPosition({ ...finalPosition, commit: true }).then((position) => {
      lastWindowBounds = {
        x: position.x,
        y: position.y,
        width: lastWindowBounds?.width ?? baseWindowWidth,
        height: lastWindowBounds?.height ?? baseWindowHeight,
      }
    }).catch(() => {})
    window.api.setPetIgnoreMouseEvents(!hovered())
  }

  const startResize = (event: PointerEvent & { currentTarget: HTMLButtonElement }) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeStart = {
      pointerId: event.pointerId,
      screenX: event.screenX,
      screenY: event.screenY,
      scale: scale(),
    }
    setResizing(true)
    window.api.setPetIgnoreMouseEvents(false)
  }

  const moveResize = (event: PointerEvent) => {
    if (!resizeStart) return
    resizeTo(
      clampScale(
        resizeStart.scale + Math.max(event.screenX - resizeStart.screenX, event.screenY - resizeStart.screenY) / 180,
      ),
    )
  }

  const finishResize = (event: PointerEvent & { currentTarget: HTMLButtonElement }) => {
    if (!resizeStart) return
    if (event.currentTarget.hasPointerCapture(resizeStart.pointerId)) {
      event.currentTarget.releasePointerCapture(resizeStart.pointerId)
    }
    resizeStart = undefined
    setResizing(false)
    clearTimeout(scaleCommitTimer)
    scaleCommitTimer = undefined
    if (pendingScale !== undefined) {
      void window.api.setPetWindowScale({ scale: pendingScale }).then((bounds) => setScale(bounds.scale))
    }
    window.api.setPetIgnoreMouseEvents(!hovered())
  }

  return (
    <>
      <style>{`
        html,
        body,
        #root {
          width: 100%;
          height: 100%;
          margin: 0;
          overflow: hidden;
          background: transparent;
          user-select: none;
          font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .pet-window {
          position: fixed;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: calc(10px * ${scale()});
          box-sizing: border-box;
        }
        .pet-stack {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 5px;
          pointer-events: auto;
          position: relative;
        }
        .pet-bubble {
          width: max-content;
          min-width: calc(116px * ${scale()});
          max-width: min(420px, calc(100vw - 18px));
          padding: 7px 10px;
          border-radius: 14px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(24, 24, 27, 0.84);
          color: white;
          opacity: 0;
          transform: translateY(4px);
          transition: opacity 140ms ease, transform 140ms ease;
          pointer-events: none;
          visibility: hidden;
        }
        .pet-bubble[data-visible="true"] {
          opacity: 1;
          transform: translateY(0);
          pointer-events: none;
          visibility: visible;
        }
        .pet-name {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 11px;
          font-weight: 650;
          line-height: 13px;
        }
        .pet-status {
          max-width: min(400px, calc(100vw - 38px));
          font-size: 11px;
          line-height: 14px;
          color: rgba(255, 255, 255, 0.76);
          white-space: normal;
          overflow-wrap: anywhere;
        }
        .pet-resize {
          position: absolute;
          right: calc(24px * ${scale()});
          bottom: calc(16px * ${scale()});
          width: calc(28px * ${scale()});
          height: calc(28px * ${scale()});
          border-radius: 999px;
          border: 0;
          background: transparent;
          color: #18181b;
          opacity: 0;
          transform: translateY(3px) scale(.96);
          transition: opacity 140ms ease, transform 140ms ease;
          cursor: nwse-resize;
          -webkit-app-region: no-drag;
          touch-action: none;
          padding: 0;
        }
        .pet-resize::before {
          content: "";
          position: absolute;
          inset: calc(4px * ${scale()});
          border-radius: 999px;
          border: 1px solid rgba(24, 24, 27, 0.12);
          background: rgba(255, 255, 255, 0.9);
        }
        .pet-window[data-hovered="true"] .pet-resize,
        .pet-resize[data-active="true"] {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
        .pet-resize svg {
          position: relative;
          width: calc(20px * ${scale()});
          height: calc(20px * ${scale()});
          margin: calc(4px * ${scale()});
          display: block;
        }
        .pet-body {
          position: relative;
          display: flex;
          width: ${bodySize()};
          height: ${bodySize()};
          align-items: center;
          justify-content: center;
          cursor: move;
          touch-action: none;
          overflow: visible;
          filter: none;
          -webkit-app-region: no-drag;
        }
        .pet-dot {
          position: absolute;
          right: calc(13px * ${scale()});
          bottom: calc(11px * ${scale()});
          width: calc(9px * ${scale()});
          height: calc(9px * ${scale()});
          border-radius: 999px;
          border: 2px solid rgba(24, 24, 27, 0.86);
        }
        .pet-dot[data-tone="ok"] {
          background: #22c55e;
        }
        .pet-dot[data-tone="warn"] {
          background: #eab308;
        }
        .pet-dot[data-tone="bad"] {
          background: #ef4444;
        }
        .pet-dot[data-tone="live"] {
          background: #60a5fa;
        }
      `}</style>
      <Show when={state().enabled}>
        <div class="pet-window" data-hovered={hovered() || resizing() || dragging()}>
          <div
            class="pet-stack"
            onMouseEnter={() => setInteractive(true)}
            onMouseLeave={() => setInteractive(false)}
            onContextMenu={openMenu}
          >
            <div class="pet-bubble" data-visible={bubbleVisible()}>
              <div class="pet-name">{labels[activity()]}</div>
              <div class="pet-status">{summary()}</div>
            </div>
            <div
              class="pet-body"
              role="button"
              aria-label={`${pet().name}: ${labels[activity()]}`}
              onClick={clickPet}
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
            >
              <Show
                when={isCodexPet(pet()) ? (pet() as DesktopPetDefinition & { kind: "codex"; webpUrl: string; metadata: NormalizedCodexPetMetadata }) : undefined}
                fallback={<ProceduralPet pet={pet()} />}
              >
                {(current) => (
                  <CodexPetSprite
                    webpUrl={current().webpUrl}
                    metadata={current().metadata}
                    animationName={codexAnimation() ?? "idle"}
                    motionEnabled={state().motion}
                    maxFps={8}
                    scale={spriteScale()}
                    alt={current().name}
                    flipX={activeMovement() === "walk-left"}
                  />
                )}
              </Show>
              <span class="pet-dot" data-tone={dotTone(activity())} />
              <button
                class="pet-resize"
                data-active={resizing()}
                type="button"
                aria-label="Resize pet"
                onPointerDown={startResize}
                onPointerMove={moveResize}
                onPointerUp={finishResize}
                onPointerCancel={finishResize}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7 13h6V7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                  <path d="M13 7 7 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </Show>
    </>
  )
}

function isImmediateActivity(activity: PetActivity) {
  return activity === "error" || activity === "waiting" || activity === "retry"
}

function isAngryActivity(activity: PetActivity) {
  return activity === "error" || activity === "retry"
}

function wanderSpeedForActivity(activity: PetActivity) {
  if (activity === "thinking") return wanderSpeed * 0.72
  if (activity === "tool" || activity === "responding") return wanderSpeed * 0.58
  if (activity === "waiting") return wanderSpeed * 0.42
  return wanderSpeed
}

function randomUnit() {
  const angle = Math.random() * Math.PI * 2
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
  }
}

function nextIdleQuipIndex(previous: number) {
  if (idleQuips.length <= 1) return 0
  const next = Math.floor(Math.random() * idleQuips.length)
  if (next !== previous) return next
  return (next + 1) % idleQuips.length
}

function nextWanderTarget(bounds: { x: number; y: number }, activeWork = false) {
  const angle = Math.random() * Math.PI * 2
  const distance = activeWork
    ? wanderMinDistance * 0.65 + Math.random() * (wanderMaxDistance * 0.72 - wanderMinDistance * 0.65)
    : wanderMinDistance + Math.random() * (wanderMaxDistance - wanderMinDistance)
  return {
    x: bounds.x + Math.cos(angle) * distance,
    y: bounds.y + Math.sin(angle) * distance * 0.7,
  }
}

function ProceduralPet(props: { pet: DesktopPetDefinition }) {
  const accent = () => props.pet.accent ?? "#6C63FF"
  return (
    <svg viewBox="0 0 64 64" width="72" height="72" role="img" aria-label={props.pet.name}>
      <defs>
        <radialGradient id={`desktop-pet-${props.pet.id}`} cx="35%" cy="25%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".95" />
          <stop offset=".35" stop-color={accent()} stop-opacity=".92" />
          <stop offset="1" stop-color={accent()} stop-opacity=".38" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="33" r="23" fill={`url(#desktop-pet-${props.pet.id})`} />
      <path d="M18 19 23 8l7 12M34 20l7-12 5 12" fill={accent()} opacity=".75" />
      <circle cx="25" cy="31" r="2.5" fill="#17151f" />
      <circle cx="39" cy="31" r="2.5" fill="#17151f" />
      <path d="M25 40c4 4 10 4 14 0" fill="none" stroke="#17151f" stroke-width="2.5" stroke-linecap="round" />
    </svg>
  )
}

function isCodexPet(
  pet: DesktopPetDefinition,
): pet is DesktopPetDefinition & { kind: "codex"; webpUrl: string; metadata: NormalizedCodexPetMetadata } {
  return pet.kind === "codex" && !!pet.webpUrl && !!pet.metadata
}

function dotTone(activity: PetActivity) {
  if (activity === "idle" || activity === "review") return "ok"
  if (activity === "waiting" || activity === "retry") return "warn"
  if (activity === "error") return "bad"
  return "live"
}

function activitySummary(activity: PetActivity, movement: PetMovementMode) {
  if (activity === "thinking") return "Thinking through the request and context."
  if (activity === "tool") return "Running tools and checking results."
  if (activity === "responding") return "Writing the response."
  if (activity === "waiting") return "Waiting for your approval or answer."
  if (activity === "retry") return "Retrying after a hiccup."
  if (activity === "error") return "Something needs attention."
  if (activity === "review") return "Finished the last action."
  if (activity === "listening") return "Listening while you type."
  if (movement === "walk-left" || movement === "walk-right") return "Wandering nearby."
  if (movement === "sleep") return "Resting until there is work."
  if (movement === "play") return "Hello. I am awake."
  return "Ready."
}

function clampScale(value: number) {
  return Math.min(Math.max(value, 0.7), 1.8)
}

render(() => <DesktopPet />, root!)
