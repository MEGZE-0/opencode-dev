export type PetActivity = "idle" | "listening" | "thinking" | "tool" | "responding" | "waiting" | "retry" | "error"

export function petActivity(input: {
  promptDirty: boolean
  working: boolean
  retry: boolean
  waiting: boolean
  toolRunning: boolean
  hasReasoning: boolean
  hasResponse: boolean
  error: boolean
}): PetActivity {
  if (input.error) return "error"
  if (input.retry) return "retry"
  if (input.waiting) return "waiting"
  if (input.toolRunning) return "tool"
  if (input.working && input.hasResponse) return "responding"
  if (input.working && input.hasReasoning) return "thinking"
  if (input.working) return "thinking"
  if (input.promptDirty) return "listening"
  return "idle"
}

export function parsePetInstallDeepLink(input: string) {
  if (!input.startsWith("nexusflow://") && !input.startsWith("codex://")) return

  let url: URL
  try {
    url = new URL(input)
  } catch {
    return
  }
  if (url.hostname !== "pets" || url.pathname !== "/install") return

  const name = url.searchParams.get("name")?.trim()
  const imageUrl = url.searchParams.get("imageUrl")?.trim()
  const description = url.searchParams.get("description")?.trim()
  if (!name || name.length > 64 || !imageUrl) return

  let image: URL
  try {
    image = new URL(imageUrl)
  } catch {
    return
  }
  if (image.protocol !== "https:") return

  return {
    name,
    imageUrl: image.href,
    ...(description ? { description: description.slice(0, 240) } : {}),
  }
}
