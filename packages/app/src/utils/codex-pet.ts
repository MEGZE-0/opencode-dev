import type { CustomPetInput } from "@/context/settings"
import type { ParsedPetInstallLink, PetActivity } from "@/utils/pet"
import {
  getFirstAvailableAnimation,
  normalizeCodexPetMetadata,
  type NormalizedCodexPetMetadata,
} from "./codex-pet-metadata"
import { isValidPetAssetUrl } from "./pet"

export type PetMovementMode = "idle" | "walk-left" | "walk-right" | "sleep" | "play"

export type ParsedCodexPetCommand = {
  kind: "codex-pet-command"
  command: string
  petName: string
  registry?: "codex-pets" | "petdex"
}

const activityAnimations: Record<PetActivity, string[]> = {
  idle: ["idle", "stand", "sit", "normal", "default"],
  listening: ["listen", "listening", "idle", "stand", "sit", "normal"],
  thinking: ["thinking", "think", "curious", "idle", "stand", "sit"],
  tool: ["work", "working", "tool", "run", "walk", "idle"],
  responding: ["talk", "talking", "speak", "speaking", "happy", "idle"],
  waiting: ["alert", "waiting", "attention", "idle"],
  retry: ["confused", "retry", "thinking", "walk", "idle"],
  error: ["error", "sad", "angry", "alert", "idle"],
  review: ["happy", "celebrate", "success", "idle"],
}
const codexPetsApiBase = "https://codex-pets.net"
const petdexManifestUrl = "https://petdex.dev/api/manifest"
const codexPetsSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function mapPetActivityToCodexAnimation(
  activity: PetActivity,
  metadata: NormalizedCodexPetMetadata,
  movementState: PetMovementMode = "idle",
) {
  if (activity === "idle" && movementState === "walk-left") {
    return firstAvailable(metadata, ["walk-left", "walkLeft", "left", "walk", "run", "idle"])
  }
  if (activity === "idle" && movementState === "walk-right") {
    return firstAvailable(metadata, ["walk-right", "walkRight", "right", "walk", "run", "idle"])
  }
  if (activity === "idle" && movementState === "sleep") {
    return firstAvailable(metadata, ["sleep", "sleeping", "idle"])
  }
  if (activity === "idle" && movementState === "play") {
    return firstAvailable(metadata, ["play", "happy", "celebrate", "idle"])
  }
  return firstAvailable(metadata, activityAnimations[activity])
}

export function parseCodexPetCommand(input: string): ParsedCodexPetCommand | null {
  const trimmed = input.trim().replace(/^\$\s*/, "")
  const codexPets = trimmed.match(/^npx\s+codex-pets\s+add\s+["']?([a-zA-Z0-9._-]+)["']?$/i)
  if (codexPets?.[1]) {
    return {
      kind: "codex-pet-command",
      command: `npx codex-pets add ${codexPets[1]}`,
      petName: codexPets[1],
      registry: "codex-pets",
    }
  }
  const petdex = trimmed.match(/^npx\s+petdex(?:@latest)?\s+install\s+["']?([a-zA-Z0-9._-]+)["']?$/i)
  if (!petdex?.[1]) return null
  return {
    kind: "codex-pet-command",
    command: `npx petdex@latest install ${petdex[1]}`,
    petName: petdex[1],
    registry: "petdex",
  }
}

export function extractCodexPetCommandFromPrompt(prompt: string): ParsedCodexPetCommand | null {
  const codexPets = prompt.match(/npx\s+codex-pets\s+add\s+["']?([a-zA-Z0-9._-]+)["']?/i)
  if (codexPets?.[1]) return parseCodexPetCommand(`npx codex-pets add ${codexPets[1]}`)
  const petdex = prompt.match(/npx\s+petdex(?:@latest)?\s+install\s+["']?([a-zA-Z0-9._-]+)["']?/i)
  if (!petdex?.[1]) return null
  return parseCodexPetCommand(`npx petdex@latest install ${petdex[1]}`)
}

export function parseCodexNewPetDeepLink(input: string): ParsedPetInstallLink | undefined {
  if (!input.startsWith("codex://")) return undefined
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return undefined
  }
  if (url.hostname !== "new") return undefined
  const command = extractCodexPetCommandFromPrompt(url.searchParams.get("prompt") ?? "")
  if (!command) return undefined
  return {
    ...command,
    name: command.petName,
  }
}

export async function loadCodexPetFromInstallLink(parsed: ParsedPetInstallLink): Promise<CustomPetInput> {
  if (parsed.kind === "legacy") {
    return {
      kind: "legacy",
      name: parsed.name,
      ...(parsed.description ? { description: parsed.description } : {}),
      imageUrl: parsed.imageUrl,
    }
  }
  if (parsed.kind === "codex-pet-command") {
    const resolved = await resolveCodexPetCommand(parsed)
    return loadCodexPetFromInstallLink(resolved)
  }

  const rawMetadata = await fetchJson(parsed.metadataUrl)
  const metadata = normalizeCodexPetMetadata(rawMetadata)
  await validateImageCanLoad(parsed.webpUrl)
  return {
    kind: "codex",
    name: parsed.name,
    ...(parsed.description ? { description: parsed.description } : {}),
    webpUrl: parsed.webpUrl,
    metadataUrl: parsed.metadataUrl,
    metadata,
    rawMetadata,
  }
}

export async function resolveCodexPetCommand(parsed: ParsedCodexPetCommand): Promise<ParsedPetInstallLink> {
  const resolved = parsed.registry === "petdex" ? await resolvePetdexPetByName(parsed.petName) : await resolveCodexPetByName(parsed.petName)
  return {
    kind: "codex",
    name: resolved.name,
    ...(resolved.description ? { description: resolved.description } : {}),
    webpUrl: resolved.webpUrl,
    metadataUrl: resolved.metadataUrl,
  }
}

export async function resolvePetdexPetByName(petName: string): Promise<{
  name: string
  webpUrl: string
  metadataUrl: string
  description?: string
}> {
  const normalizedPetName = petName.trim().toLowerCase()
  if (!codexPetsSlugPattern.test(normalizedPetName)) {
    throw new Error("Petdex pet names must be lowercase slugs like noir-webling.")
  }

  const manifest = await fetchJson(petdexManifestUrl)
  if (!isRecord(manifest) || !Array.isArray(manifest.pets)) {
    throw new Error("Petdex registry returned an invalid manifest.")
  }
  const pet = manifest.pets.find(
    (item): item is Record<string, unknown> => isRecord(item) && item.slug === normalizedPetName,
  )
  if (!pet) throw new Error(`Petdex could not find "${normalizedPetName}".`)
  if (typeof pet.spritesheetUrl !== "string" || !isValidPetAssetUrl(pet.spritesheetUrl)) {
    throw new Error("Petdex did not provide a valid sprite URL.")
  }
  if (typeof pet.petJsonUrl !== "string" || !isValidPetAssetUrl(pet.petJsonUrl)) {
    throw new Error("Petdex did not provide a valid metadata URL.")
  }
  return {
    name: typeof pet.displayName === "string" ? pet.displayName : normalizedPetName,
    description: typeof pet.kind === "string" ? `Petdex ${pet.kind}.` : "Petdex pet.",
    webpUrl: new URL(pet.spritesheetUrl).href,
    metadataUrl: new URL(pet.petJsonUrl).href,
  }
}

export async function resolveCodexPetByName(petName: string): Promise<{
  name: string
  webpUrl: string
  metadataUrl: string
  description?: string
}> {
  const normalizedPetName = petName.trim().toLowerCase()
  if (!codexPetsSlugPattern.test(normalizedPetName)) {
    throw new Error("Codex pet names must be lowercase slugs like clawd or tiny-dino.")
  }

  const metadataUrl = `${codexPetsApiBase}/api/pets/${encodeURIComponent(normalizedPetName)}/share-data`
  const share = await fetchJson(metadataUrl)
  if (!isRecord(share) || !isRecord(share.pet)) {
    throw new Error("Codex pet registry returned an invalid response.")
  }
  if (typeof share.pet.spritesheetUrl !== "string" || !isValidPetAssetUrl(share.pet.spritesheetUrl)) {
    throw new Error("Codex pet registry did not provide a valid sprite URL.")
  }
  return {
    name: typeof share.pet.displayName === "string" ? share.pet.displayName : normalizedPetName,
    ...(typeof share.pet.description === "string" ? { description: share.pet.description } : {}),
    webpUrl: new URL(share.pet.spritesheetUrl).href,
    metadataUrl,
  }
}

export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not fetch pet metadata (${response.status}).`)
  try {
    return await response.json()
  } catch {
    throw new Error("Pet metadata is not valid JSON.")
  }
}

export function validateImageCanLoad(url: string) {
  if (typeof Image === "undefined") return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => reject(new Error("Pet sprite image could not be loaded."))
    image.referrerPolicy = "no-referrer"
    image.src = url
  })
}

function firstAvailable(metadata: NormalizedCodexPetMetadata, candidates: string[]) {
  return getFirstAvailableAnimation(metadata, candidates) ?? Object.keys(metadata.animations)[0] ?? "idle"
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input)
}
