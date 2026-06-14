import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js"
import type { CustomPet } from "@/context/settings"
import type { PetActivity } from "@/utils/pet"

export type PetDefinition = {
  id: string
  name: string
  description: string
  imageUrl?: string
  accent: string
}

export const BUILTIN_PETS: PetDefinition[] = [
  {
    id: "nexus",
    name: "Nexus",
    description: "A calm orchestration companion.",
    accent: "#6C63FF",
  },
  {
    id: "spark",
    name: "Spark",
    description: "A bright companion for fast builds.",
    accent: "#F59E0B",
  },
  {
    id: "mint",
    name: "Mint",
    description: "A focused companion for careful reviews.",
    accent: "#10B981",
  },
]

const labels: Record<PetActivity | "review", string> = {
  idle: "Ready when you are",
  listening: "Reading your request",
  thinking: "Thinking it through",
  tool: "Working with tools",
  responding: "Writing the response",
  waiting: "Waiting for your input",
  retry: "Trying again",
  error: "Needs attention",
  review: "Ready for review",
}

export function PetCompanion(props: { selected: string; custom: CustomPet[]; activity: PetActivity; motion: boolean }) {
  const pet = createMemo<PetDefinition>(() => {
    const builtin = BUILTIN_PETS.find((item) => item.id === props.selected)
    if (builtin) return builtin
    const custom = props.custom.find((item) => item.id === props.selected)
    if (!custom) return BUILTIN_PETS[0]!
    return {
      ...custom,
      accent: "#6C63FF",
      description: custom.description ?? "A custom companion.",
    }
  })
  const [visibleActivity, setVisibleActivity] = createSignal<PetActivity | "review">(props.activity)
  let previous = props.activity
  let reviewTimer: ReturnType<typeof setTimeout> | undefined

  createEffect(() => {
    const current = props.activity
    clearTimeout(reviewTimer)
    if (current === "idle" && ["thinking", "tool", "responding", "retry"].includes(previous)) {
      setVisibleActivity("review")
      reviewTimer = setTimeout(() => setVisibleActivity("idle"), 6000)
      previous = current
      return
    }
    setVisibleActivity(current)
    previous = current
  })

  onCleanup(() => clearTimeout(reviewTimer))

  return (
    <div
      data-component="pet-companion"
      data-state={visibleActivity()}
      data-motion={props.motion ? "on" : "off"}
      class="pointer-events-none absolute bottom-[calc(100%+10px)] right-3 z-20 flex items-end gap-2"
      aria-live="polite"
    >
      <style>{`
        @keyframes nexusflow-pet-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
        @keyframes nexusflow-pet-think { 0%,100% { transform: rotate(-3deg) translateY(0) } 50% { transform: rotate(3deg) translateY(-4px) } }
        @keyframes nexusflow-pet-tool { 0%,100% { transform: translateX(-2px) } 50% { transform: translateX(2px) } }
        @keyframes nexusflow-pet-speak { 0%,100% { transform: scale(1) } 50% { transform: scale(1.07) } }
        @keyframes nexusflow-pet-alert { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-6deg) } 75% { transform: rotate(6deg) } }
        [data-component="pet-companion"][data-motion="on"][data-state="idle"] [data-slot="pet-body"] { animation: nexusflow-pet-float 3.2s ease-in-out infinite; }
        [data-component="pet-companion"][data-motion="on"][data-state="thinking"] [data-slot="pet-body"],
        [data-component="pet-companion"][data-motion="on"][data-state="retry"] [data-slot="pet-body"] { animation: nexusflow-pet-think 1.2s ease-in-out infinite; }
        [data-component="pet-companion"][data-motion="on"][data-state="tool"] [data-slot="pet-body"] { animation: nexusflow-pet-tool .42s ease-in-out infinite; }
        [data-component="pet-companion"][data-motion="on"][data-state="responding"] [data-slot="pet-body"],
        [data-component="pet-companion"][data-motion="on"][data-state="listening"] [data-slot="pet-body"] { animation: nexusflow-pet-speak 1s ease-in-out infinite; }
        [data-component="pet-companion"][data-motion="on"][data-state="waiting"] [data-slot="pet-body"],
        [data-component="pet-companion"][data-motion="on"][data-state="error"] [data-slot="pet-body"] { animation: nexusflow-pet-alert .65s ease-in-out infinite; }
      `}</style>
      <div class="mb-1 max-w-[170px] rounded-lg border border-v2-border-border-muted bg-v2-background-bg-layer-01 px-2.5 py-1.5 shadow-[var(--v2-elevation-floating)]">
        <div class="truncate text-[11px] font-[600] leading-4 text-v2-text-text-base">{pet().name}</div>
        <div class="truncate text-[11px] font-[440] leading-4 text-v2-text-text-faint">{labels[visibleActivity()]}</div>
      </div>
      <div
        data-slot="pet-body"
        class="relative flex size-16 items-center justify-center overflow-hidden rounded-[22px] border border-v2-border-border-muted bg-v2-background-bg-layer-01 shadow-[var(--v2-elevation-floating)]"
        style={{ "--pet-accent": pet().accent }}
      >
        <Show
          when={pet().imageUrl}
          fallback={
            <svg viewBox="0 0 64 64" class="size-full" role="img" aria-label={pet().name}>
              <defs>
                <radialGradient id={`pet-${pet().id}`} cx="35%" cy="25%">
                  <stop offset="0" stop-color="#ffffff" stop-opacity=".95" />
                  <stop offset=".35" stop-color={pet().accent} stop-opacity=".9" />
                  <stop offset="1" stop-color={pet().accent} stop-opacity=".35" />
                </radialGradient>
              </defs>
              <circle cx="32" cy="33" r="23" fill={`url(#pet-${pet().id})`} />
              <path d="M18 19 23 8l7 12M34 20l7-12 5 12" fill={pet().accent} opacity=".75" />
              <circle cx="25" cy="31" r="2.5" fill="#17151f" />
              <circle cx="39" cy="31" r="2.5" fill="#17151f" />
              <path
                d={visibleActivity() === "error" ? "M25 43c4-4 10-4 14 0" : "M25 40c4 4 10 4 14 0"}
                fill="none"
                stroke="#17151f"
                stroke-width="2.5"
                stroke-linecap="round"
              />
              <Show when={["thinking", "retry"].includes(visibleActivity())}>
                <circle cx="50" cy="10" r="3" fill={pet().accent} />
                <circle cx="57" cy="4" r="2" fill={pet().accent} opacity=".65" />
              </Show>
            </svg>
          }
        >
          {(src) => (
            <img
              src={src()}
              alt={pet().name}
              class="size-full object-contain p-1"
              referrerpolicy="no-referrer"
              draggable={false}
            />
          )}
        </Show>
        <div
          class="absolute bottom-1 right-1 size-2.5 rounded-full border-2 border-v2-background-bg-layer-01"
          classList={{
            "bg-icon-success-base": visibleActivity() === "review" || visibleActivity() === "idle",
            "bg-icon-warning-base": visibleActivity() === "waiting" || visibleActivity() === "retry",
            "bg-icon-critical-base": visibleActivity() === "error",
            "bg-icon-info-active": !["review", "idle", "waiting", "retry", "error"].includes(visibleActivity()),
          }}
        />
      </div>
    </div>
  )
}
