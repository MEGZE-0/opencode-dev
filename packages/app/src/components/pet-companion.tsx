import { createEffect, createMemo, createSignal, onCleanup, onMount, Show, type JSX } from "solid-js"
import { Portal } from "solid-js/web"
import type { CustomPet } from "@/context/settings"
import { CodexPetSprite } from "./codex-pet-sprite"
import { mapPetActivityToCodexAnimation, type PetMovementMode } from "@/utils/codex-pet"
import { getPetAssetForActivity, type PetActivity, type PetBehavior, type PetPosition } from "@/utils/pet"
import type { NormalizedCodexPetMetadata } from "@/utils/codex-pet-metadata"

export type PetDefinition = {
  kind?: "legacy" | "codex"
  id: string
  name: string
  description: string
  imageUrl?: string
  webpUrl?: string
  metadata?: NormalizedCodexPetMetadata
  accent: string
  size?: number
}

export const BUILTIN_PETS: PetDefinition[] = [
  {
    kind: "legacy",
    id: "nexus",
    name: "Nexus",
    description: "A calm orchestration companion.",
    accent: "#6C63FF",
    size: 68,
  },
  {
    kind: "legacy",
    id: "spark",
    name: "Spark",
    description: "A bright companion for fast builds.",
    accent: "#F59E0B",
    size: 68,
  },
  {
    kind: "legacy",
    id: "mint",
    name: "Mint",
    description: "A focused companion for careful reviews.",
    accent: "#10B981",
    size: 68,
  },
]

export function resolvePetDefinition(selected: string, custom: CustomPet[]): PetDefinition {
  const builtin = BUILTIN_PETS.find((item) => item.id === selected)
  if (builtin) return builtin
  const match = custom.find((item) => item.id === selected)
  if (!match) return BUILTIN_PETS[0]
  return {
    ...match,
    accent: "#6C63FF",
    description: match.description ?? "A custom companion.",
  }
}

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

const defaultPosition: PetPosition = {
  mode: "anchored",
  anchor: "bottom-right",
}

const defaultBehavior: Required<PetBehavior> = {
  movementEnabled: true,
  interactionsEnabled: true,
  freePosition: true,
}

export function PetCompanion(props: {
  selected: string
  custom: CustomPet[]
  activity: PetActivity
  motion: boolean
  position?: PetPosition
  behavior?: PetBehavior
  setPosition: (position: PetPosition) => void
}) {
  const pet = createMemo<PetDefinition>(() => resolvePetDefinition(props.selected, props.custom))
  const behavior = createMemo(() => ({ ...defaultBehavior, ...props.behavior }))
  const petSize = createMemo(() => Math.max(48, Math.min(pet().size ?? 68, 160)))
  const petPosition = createMemo(() => props.position ?? defaultPosition)
  const [visibleActivity, setVisibleActivity] = createSignal<PetActivity>(props.activity)
  const [temporaryMovement, setTemporaryMovement] = createSignal<PetMovementMode | undefined>()
  const [movement, setMovement] = createSignal<PetMovementMode>("idle")
  const [hovered, setHovered] = createSignal(false)
  const [focused, setFocused] = createSignal(false)
  const [dragging, setDragging] = createSignal(false)
  const [dragged, setDragged] = createSignal(false)
  const [localPosition, setLocalPosition] = createSignal(defaultFreePosition(petSize()))
  const [direction, setDirection] = createSignal<1 | -1>(-1)
  let previous = props.activity
  let reviewTimer: ReturnType<typeof setTimeout> | undefined
  let expressionTimer: ReturnType<typeof setTimeout> | undefined
  let movementRaf: number | undefined
  let lastMove = 0
  let nextDecision = 0
  let dragStart:
    | {
        pointerId: number
        clientX: number
        clientY: number
        position: { x: number; y: number }
        moved: boolean
      }
    | undefined

  createEffect(() => {
    const current = props.activity
    clearTimeout(reviewTimer)
    if (current !== "idle") {
      setTemporaryMovement(undefined)
      setMovement("idle")
    }
    if (current === "idle" && ["thinking", "tool", "responding", "retry"].includes(previous)) {
      setVisibleActivity("review")
      reviewTimer = setTimeout(() => setVisibleActivity("idle"), 6000)
      previous = current
      return
    }
    setVisibleActivity(current)
    previous = current
  })

  createEffect(() => {
    const position = petPosition()
    if (position.mode !== "free") return
    setLocalPosition(
      clampPosition(
        {
          x: position.x ?? defaultFreePosition(petSize()).x,
          y: position.y ?? defaultFreePosition(petSize()).y,
        },
        petSize(),
      ),
    )
  })

  onMount(() => {
    const resize = () => {
      const next = clampPosition(localPosition(), petSize())
      setLocalPosition(next)
      if (petPosition().mode === "free") props.setPosition({ mode: "free", x: next.x, y: next.y })
    }
    window.addEventListener("resize", resize)
    onCleanup(() => window.removeEventListener("resize", resize))
  })

  createEffect(() => {
    if (movementRaf !== undefined) cancelAnimationFrame(movementRaf)
    movementRaf = undefined
    if (!props.motion || !behavior().movementEnabled || dragging() || hovered() || visibleActivity() !== "idle") return
    if (petPosition().mode === "free") return

    const tick = (now: number) => {
      if (lastMove === 0) lastMove = now
      if (now > nextDecision) {
        setMovement(Math.random() > 0.55 ? (direction() === 1 ? "walk-right" : "walk-left") : "idle")
        nextDecision = now + 2200 + Math.random() * 3200
      }
      const elapsed = Math.min(0.05, (now - lastMove) / 1000)
      lastMove = now
      if (movement() === "walk-left" || movement() === "walk-right") {
        const next = clampPosition(
          {
            x: localPosition().x + direction() * 32 * elapsed,
            y: Math.max(8, window.innerHeight - petSize() - 24),
          },
          petSize(),
        )
        if (next.x <= 8) {
          setDirection(1)
          setMovement("walk-right")
        }
        if (next.x >= window.innerWidth - petSize() - 8) {
          setDirection(-1)
          setMovement("walk-left")
        }
        setLocalPosition(next)
      }
      movementRaf = requestAnimationFrame(tick)
    }
    setLocalPosition(defaultFreePosition(petSize()))
    lastMove = 0
    nextDecision = 0
    movementRaf = requestAnimationFrame(tick)
  })

  onCleanup(() => {
    clearTimeout(reviewTimer)
    clearTimeout(expressionTimer)
    if (movementRaf !== undefined) cancelAnimationFrame(movementRaf)
  })

  const displayActivity = createMemo(() => visibleActivity())
  const activeMovement = createMemo(() => temporaryMovement() ?? movement())
  const displayAsset = createMemo(() => getPetAssetForActivity(pet(), displayActivity()))
  const showTooltip = createMemo(
    () => hovered() || focused() || dragging() || ["waiting", "retry", "error"].includes(displayActivity()),
  )
  const codexAnimation = createMemo(() => {
    const current = pet()
    if (!isCodexPet(current)) return undefined
    return mapPetActivityToCodexAnimation(displayActivity(), current.metadata, activeMovement())
  })
  const legacyAnimation = createMemo(() => props.motion && !isCodexPet(pet()))
  const shouldUseLocalPosition = createMemo(
    () => dragging() || petPosition().mode === "free" || (props.motion && behavior().movementEnabled),
  )
  const wrapperStyle = createMemo<JSX.CSSProperties>(() => {
    if (shouldUseLocalPosition()) {
      return {
        position: "fixed",
        left: `${localPosition().x}px`,
        top: `${localPosition().y}px`,
        "z-index": 50,
      }
    }
    if (petPosition().anchor === "bottom-left") {
      return {
        position: "fixed",
        left: "24px",
        bottom: "24px",
        "z-index": 50,
      }
    }
    return {
      position: "fixed",
      right: "24px",
      bottom: "24px",
      "z-index": 50,
    }
  })

  const startDrag = (event: PointerEvent & { currentTarget: HTMLButtonElement }) => {
    if (event.button !== 0 || !behavior().freePosition) return
    const rect = event.currentTarget.getBoundingClientRect()
    const position = clampPosition({ x: rect.left, y: rect.top }, petSize())
    setLocalPosition(position)
    setDragging(true)
    setDragged(false)
    dragStart = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      position,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  const moveDrag = (event: PointerEvent) => {
    if (!dragStart) return
    const next = clampPosition(
      {
        x: dragStart.position.x + event.clientX - dragStart.clientX,
        y: dragStart.position.y + event.clientY - dragStart.clientY,
      },
      petSize(),
    )
    if (Math.abs(event.clientX - dragStart.clientX) > 3 || Math.abs(event.clientY - dragStart.clientY) > 3) {
      dragStart.moved = true
      setDragged(true)
    }
    setLocalPosition(next)
  }

  const finishDrag = (event: PointerEvent & { currentTarget: HTMLButtonElement }) => {
    if (!dragStart) return
    if (event.currentTarget.hasPointerCapture(dragStart.pointerId)) {
      event.currentTarget.releasePointerCapture(dragStart.pointerId)
    }
    const moved = dragStart.moved
    dragStart = undefined
    setDragging(false)
    if (!moved) return
    props.setPosition({ mode: "free", x: localPosition().x, y: localPosition().y })
  }

  const cancelDrag = (event: PointerEvent & { currentTarget: HTMLButtonElement }) => {
    if (!dragStart) return
    if (event.currentTarget.hasPointerCapture(dragStart.pointerId)) {
      event.currentTarget.releasePointerCapture(dragStart.pointerId)
    }
    dragStart = undefined
    setDragging(false)
  }

  const clickPet = () => {
    if (dragged()) {
      setDragged(false)
      return
    }
    if (!behavior().interactionsEnabled) return
    if (["waiting", "error", "tool"].includes(props.activity)) return
    clearTimeout(expressionTimer)
    setTemporaryMovement("play")
    expressionTimer = setTimeout(() => setTemporaryMovement(undefined), 1400)
  }

  return (
    <Portal>
      <div
        data-component="pet-companion"
        data-state={displayActivity()}
        data-motion={props.motion ? "on" : "off"}
        data-legacy={legacyAnimation() ? "on" : "off"}
        class="pointer-events-none flex items-end gap-2"
        style={wrapperStyle()}
        aria-live="polite"
      >
        <style>{`
          @keyframes nexusflow-pet-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
          @keyframes nexusflow-pet-think { 0%,100% { transform: rotate(-3deg) translateY(0) } 50% { transform: rotate(3deg) translateY(-4px) } }
          @keyframes nexusflow-pet-tool { 0%,100% { transform: translateX(-2px) } 50% { transform: translateX(2px) } }
          @keyframes nexusflow-pet-speak { 0%,100% { transform: scale(1) } 50% { transform: scale(1.07) } }
          @keyframes nexusflow-pet-alert { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-6deg) } 75% { transform: rotate(6deg) } }
          [data-component="pet-companion"][data-legacy="on"][data-state="idle"] [data-slot="pet-body"] { animation: nexusflow-pet-float 3.2s ease-in-out infinite; }
          [data-component="pet-companion"][data-legacy="on"][data-state="thinking"] [data-slot="pet-body"],
          [data-component="pet-companion"][data-legacy="on"][data-state="retry"] [data-slot="pet-body"] { animation: nexusflow-pet-think 1.2s ease-in-out infinite; }
          [data-component="pet-companion"][data-legacy="on"][data-state="tool"] [data-slot="pet-body"] { animation: nexusflow-pet-tool .42s ease-in-out infinite; }
          [data-component="pet-companion"][data-legacy="on"][data-state="responding"] [data-slot="pet-body"],
          [data-component="pet-companion"][data-legacy="on"][data-state="listening"] [data-slot="pet-body"] { animation: nexusflow-pet-speak 1s ease-in-out infinite; }
          [data-component="pet-companion"][data-legacy="on"][data-state="waiting"] [data-slot="pet-body"],
          [data-component="pet-companion"][data-legacy="on"][data-state="error"] [data-slot="pet-body"] { animation: nexusflow-pet-alert .65s ease-in-out infinite; }
        `}</style>
        <div
          role="status"
          class="mb-1 max-w-[190px] rounded-lg border border-v2-border-border-muted bg-v2-background-bg-layer-01 px-2.5 py-1.5 shadow-[var(--v2-elevation-floating)] transition-opacity duration-150 motion-reduce:transition-none"
          classList={{ "opacity-100": showTooltip(), "opacity-0": !showTooltip() }}
        >
          <div class="truncate text-[11px] font-[600] leading-4 text-v2-text-text-base">{pet().name}</div>
          <div class="truncate text-[11px] font-[440] leading-4 text-v2-text-text-faint">
            {labels[displayActivity()]}
          </div>
        </div>
        <button
          type="button"
          data-slot="pet-body"
          class="pointer-events-auto relative flex shrink-0 cursor-grab touch-none select-none items-center justify-center overflow-hidden rounded-[22px] border border-v2-border-border-muted bg-v2-background-bg-layer-01 p-0 shadow-[var(--v2-elevation-floating)] outline-none transition-transform focus-visible:ring-2 focus-visible:ring-v2-border-border-focus active:cursor-grabbing motion-reduce:transition-none"
          style={{
            width: `${petSize()}px`,
            height: `${petSize()}px`,
            "--pet-accent": pet().accent,
          }}
          aria-label={`${pet().name}: ${labels[displayActivity()]}`}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={cancelDrag}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={clickPet}
        >
          <Show
            when={isCodexPet(pet()) && codexAnimation()}
            fallback={<LegacyPetRenderer pet={pet()} asset={displayAsset()} activity={displayActivity()} />}
          >
            {(animationName) => {
              const current = pet()
              return (
                <Show when={isCodexPet(current)} fallback={null}>
                  <CodexPetSprite
                    webpUrl={current.webpUrl!}
                    metadata={current.metadata!}
                    animationName={animationName()}
                    motionEnabled={props.motion}
                    alt={current.name}
                    flipX={activeMovement() === "walk-left"}
                  />
                </Show>
              )
            }}
          </Show>
          <div
            class="absolute bottom-1 right-1 size-2.5 rounded-full border-2 border-v2-background-bg-layer-01"
            classList={{
              "bg-icon-success-base": displayActivity() === "review" || displayActivity() === "idle",
              "bg-icon-warning-base": displayActivity() === "waiting" || displayActivity() === "retry",
              "bg-icon-critical-base": displayActivity() === "error",
              "bg-icon-info-active": !["review", "idle", "waiting", "retry", "error"].includes(displayActivity()),
            }}
          />
        </button>
      </div>
    </Portal>
  )
}

function LegacyPetRenderer(props: { pet: PetDefinition; asset: string | undefined; activity: PetActivity }) {
  return (
    <Show when={props.asset} fallback={<ProceduralPet pet={props.pet} activity={props.activity} />}>
      {(src) => (
        <img
          src={src()}
          alt={props.pet.name}
          class="size-full object-contain p-1"
          referrerpolicy="no-referrer"
          draggable={false}
        />
      )}
    </Show>
  )
}

function ProceduralPet(props: { pet: PetDefinition; activity: PetActivity }) {
  return (
    <svg viewBox="0 0 64 64" class="size-full" role="img" aria-label={props.pet.name}>
      <defs>
        <radialGradient id={`pet-${props.pet.id}`} cx="35%" cy="25%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".95" />
          <stop offset=".35" stop-color={props.pet.accent} stop-opacity=".9" />
          <stop offset="1" stop-color={props.pet.accent} stop-opacity=".35" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="33" r="23" fill={`url(#pet-${props.pet.id})`} />
      <path d="M18 19 23 8l7 12M34 20l7-12 5 12" fill={props.pet.accent} opacity=".75" />
      <circle cx="25" cy="31" r="2.5" fill="#17151f" />
      <circle cx="39" cy="31" r="2.5" fill="#17151f" />
      <path
        d={props.activity === "error" ? "M25 43c4-4 10-4 14 0" : "M25 40c4 4 10 4 14 0"}
        fill="none"
        stroke="#17151f"
        stroke-width="2.5"
        stroke-linecap="round"
      />
      <Show when={["thinking", "retry"].includes(props.activity)}>
        <circle cx="50" cy="10" r="3" fill={props.pet.accent} />
        <circle cx="57" cy="4" r="2" fill={props.pet.accent} opacity=".65" />
      </Show>
    </svg>
  )
}

function isCodexPet(
  pet: PetDefinition,
): pet is PetDefinition & { kind: "codex"; webpUrl: string; metadata: NormalizedCodexPetMetadata } {
  return pet.kind === "codex" && !!pet.webpUrl && !!pet.metadata
}

function defaultFreePosition(size: number) {
  if (typeof window === "undefined") return { x: 24, y: 24 }
  return {
    x: Math.max(8, window.innerWidth - size - 24),
    y: Math.max(8, window.innerHeight - size - 24),
  }
}

function clampPosition(position: { x: number; y: number }, size: number) {
  if (typeof window === "undefined") return position
  return {
    x: Math.min(Math.max(8, position.x), Math.max(8, window.innerWidth - size - 8)),
    y: Math.min(Math.max(8, position.y), Math.max(8, window.innerHeight - size - 8)),
  }
}
