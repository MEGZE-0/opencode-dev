import type { NormalizedCodexPetMetadata } from "./codex-pet-metadata"

export type PetActivity =
  | "idle"
  | "listening"
  | "thinking"
  | "tool"
  | "responding"
  | "waiting"
  | "retry"
  | "error"
  | "review"

export type PetAssetType = "image" | "gif" | "spritesheet" | "lottie"
export type PetAnchor = "bottom-right" | "bottom-left" | "free"
export type PetAssets = Partial<Record<PetActivity, string>>
export type PetBehavior = {
  movementEnabled?: boolean
  interactionsEnabled?: boolean
  freePosition?: boolean
}
export type PetPosition = {
  mode: "anchored" | "free"
  x?: number
  y?: number
  anchor?: Exclude<PetAnchor, "free">
}
export type LegacyPetDefinition = {
  kind?: "legacy"
  id: string
  name: string
  description?: string
  imageUrl: string
  accent?: string
  assets?: PetAssets
  assetType?: PetAssetType
  size?: number
  anchor?: PetAnchor
}
export type CodexPetDefinition = {
  kind: "codex"
  id: string
  name: string
  description?: string
  webpUrl: string
  metadataUrl?: string
  metadata: NormalizedCodexPetMetadata
  rawMetadata?: unknown
  accent?: string
  size?: number
  anchor?: PetAnchor
}
export type PetDefinition = LegacyPetDefinition | CodexPetDefinition
export type ParsedPetInstallLink =
  | {
      kind: "legacy"
      name: string
      description?: string
      imageUrl: string
    }
  | {
      kind: "codex"
      name: string
      description?: string
      webpUrl: string
      metadataUrl: string
    }
  | {
      kind: "codex-pet-command"
      name?: string
      petName: string
      command: string
      registry?: "codex-pets" | "petdex"
      description?: string
    }

export const petActivities = [
  "idle",
  "listening",
  "thinking",
  "tool",
  "responding",
  "waiting",
  "retry",
  "error",
  "review",
] as const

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

export function getPetAssetForActivity(
  pet: { imageUrl?: string; assets?: PetAssets },
  activity: PetActivity,
): string | undefined {
  return pet.assets?.[activity] ?? pet.assets?.idle ?? pet.imageUrl
}

export function normalizePetBaseUrl(input: string) {
  if (!isValidPetAssetUrl(input)) return undefined
  return new URL(input).href.replace(/\/+$/, "")
}

export function buildPetAssetsFromBaseUrl(baseUrl: string, assetType: PetAssetType = "gif"): PetAssets | undefined {
  const normalized = normalizePetBaseUrl(baseUrl)
  if (!normalized) return undefined
  const extension = assetType === "lottie" ? "json" : assetType === "gif" ? "gif" : "png"
  return Object.fromEntries(petActivities.map((activity) => [activity, `${normalized}/${activity}.${extension}`]))
}

export function isValidPetAssetUrl(input: string) {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return false
  }
  if (url.protocol === "https:") return true
  if (url.protocol !== "http:") return false
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname)
}

export function parsePetAssetsParam(input: string): PetAssets | undefined {
  let decoded: unknown
  try {
    decoded = JSON.parse(input)
  } catch {
    return undefined
  }
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return undefined
  const assets = Object.fromEntries(
    Object.entries(decoded).flatMap((entry) => {
      if (!isPetActivity(entry[0]) || typeof entry[1] !== "string") return []
      const trimmed = entry[1].trim()
      if (!isValidPetAssetUrl(trimmed)) return []
      return [[entry[0], new URL(trimmed).href] as const]
    }),
  )
  if (Object.keys(assets).length === 0) return undefined
  return assets
}

export function parsePetInstallDeepLink(input: string): ParsedPetInstallLink | undefined {
  const command = parseRawCodexPetCommand(input)
  if (command) return command
  if (!input.startsWith("nexusflow://") && !input.startsWith("codex://")) return undefined

  let url: URL
  try {
    url = new URL(input)
  } catch {
    return undefined
  }
  if (url.hostname !== "pets" || url.pathname !== "/install") return undefined

  const name = url.searchParams.get("name")?.trim()
  const imageUrl = url.searchParams.get("imageUrl")?.trim()
  const description = url.searchParams.get("description")?.trim()
  const directWebpUrl = url.searchParams.get("webpUrl")?.trim() ?? url.searchParams.get("spriteUrl")?.trim()
  const directMetadataUrl = url.searchParams.get("metadataUrl")?.trim() ?? url.searchParams.get("jsonUrl")?.trim()
  const baseUrl = normalizePetBaseUrl(url.searchParams.get("baseUrl")?.trim() ?? "")
  const webpFile = url.searchParams.get("webp")?.trim() || "pet.webp"
  const jsonFile = url.searchParams.get("json")?.trim() || "pet.json"
  const webpUrl = directWebpUrl ?? (baseUrl ? `${baseUrl}/${encodePathSegment(webpFile)}` : undefined)
  const metadataUrl = directMetadataUrl ?? (baseUrl ? `${baseUrl}/${encodePathSegment(jsonFile)}` : undefined)

  if (!name || name.length > 64) return undefined
  if (webpUrl || metadataUrl) {
    if (!webpUrl || !metadataUrl) return undefined
    if (!isValidPetAssetUrl(webpUrl) || !isValidPetAssetUrl(metadataUrl)) return undefined
    return {
      kind: "codex",
      name,
      webpUrl: new URL(webpUrl).href,
      metadataUrl: new URL(metadataUrl).href,
      ...(description ? { description: description.slice(0, 240) } : {}),
    }
  }
  if (!imageUrl || !isValidPetAssetUrl(imageUrl)) return undefined

  return {
    kind: "legacy",
    name,
    imageUrl: new URL(imageUrl).href,
    ...(description ? { description: description.slice(0, 240) } : {}),
  }
}

function isPetActivity(input: string): input is PetActivity {
  return petActivities.some((activity) => activity === input)
}

function parseRawCodexPetCommand(input: string): ParsedPetInstallLink | undefined {
  const trimmed = input.trim().replace(/^\$\s*/, "")
  const codexPets = trimmed.match(/^npx\s+codex-pets\s+add\s+["']?([a-zA-Z0-9._-]+)["']?$/i)
  if (codexPets?.[1]) {
    return {
      kind: "codex-pet-command",
      name: codexPets[1],
      petName: codexPets[1],
      command: `npx codex-pets add ${codexPets[1]}`,
      registry: "codex-pets",
    }
  }
  const petdex = trimmed.match(/^npx\s+petdex(?:@latest)?\s+install\s+["']?([a-zA-Z0-9._-]+)["']?$/i)
  if (!petdex?.[1]) return undefined
  return {
    kind: "codex-pet-command",
    name: petdex[1],
    petName: petdex[1],
    command: `npx petdex@latest install ${petdex[1]}`,
    registry: "petdex",
  }
}

function encodePathSegment(input: string) {
  return input
    .split("/")
    .filter((part) => part.length > 0)
    .map(encodeURIComponent)
    .join("/")
}
