export type NormalizedPetFrame =
  | {
      type: "index"
      index: number
    }
  | {
      type: "rect"
      x: number
      y: number
      width: number
      height: number
    }

export type NormalizedPetAnimation = {
  name: string
  frames: NormalizedPetFrame[]
  fps: number
  loop: boolean
  next?: string
}

export type NormalizedCodexPetMetadata = {
  version?: string
  frameWidth: number
  frameHeight: number
  imageWidth?: number
  imageHeight?: number
  scale?: number
  animations: Record<string, NormalizedPetAnimation>
  aliases?: Record<string, string>
}

export function normalizeCodexPetMetadata(raw: unknown): NormalizedCodexPetMetadata {
  if (!isRecord(raw)) throw new Error("Pet metadata must be a JSON object.")

  const shareMetadata = normalizeCodexPetShareMetadata(raw)
  if (shareMetadata) return shareMetadata

  const frameWidth = readNumber(raw, ["frameWidth", "frame_width", "width", "spriteWidth"])
  const frameHeight = readNumber(raw, ["frameHeight", "frame_height", "height", "spriteHeight"])
  if (!frameWidth || !frameHeight) throw new Error("Pet metadata is missing frame width or frame height.")

  const rawAnimations = readRecord(raw, ["animations", "states", "clips"])
  if (!rawAnimations) throw new Error("Pet metadata is missing animations.")

  const animations = Object.fromEntries(
    Object.entries(rawAnimations).flatMap((entry) => {
      const animation = normalizeAnimation(entry[0], entry[1])
      return animation ? [[entry[0], animation] as const] : []
    }),
  )
  if (Object.keys(animations).length === 0) throw new Error("Pet metadata does not contain valid animations.")

  const aliases = readRecord(raw, ["aliases"])
  const imageWidth = readNumber(raw, ["imageWidth", "image_width", "sheetWidth"])
  const imageHeight = readNumber(raw, ["imageHeight", "image_height", "sheetHeight"])
  const scale = readNumber(raw, ["scale"])
  return {
    ...(typeof raw.version === "string" ? { version: raw.version } : {}),
    frameWidth,
    frameHeight,
    ...(imageWidth ? { imageWidth } : {}),
    ...(imageHeight ? { imageHeight } : {}),
    ...(scale ? { scale } : {}),
    animations,
    ...(aliases ? { aliases: normalizeAliases(aliases) } : {}),
  }
}

export function isNormalizedCodexPetMetadata(value: unknown): value is NormalizedCodexPetMetadata {
  return (
    isRecord(value) &&
    typeof value.frameWidth === "number" &&
    typeof value.frameHeight === "number" &&
    isRecord(value.animations)
  )
}

export function getAnimation(metadata: NormalizedCodexPetMetadata, name: string) {
  return metadata.animations[resolveAnimationAlias(metadata, name)]
}

export function resolveAnimationAlias(metadata: NormalizedCodexPetMetadata, requested: string) {
  const seen = new Set<string>()
  let current = requested
  while (metadata.aliases?.[current] && !seen.has(current)) {
    seen.add(current)
    current = metadata.aliases[current]
  }
  return current
}

export function getFirstAvailableAnimation(metadata: NormalizedCodexPetMetadata, candidates: string[]) {
  return candidates.map((name) => resolveAnimationAlias(metadata, name)).find((name) => !!metadata.animations[name])
}

function normalizeAnimation(name: string, input: unknown): NormalizedPetAnimation | undefined {
  const data = Array.isArray(input) ? { frames: input } : input
  if (!isRecord(data)) return undefined
  const framesValue = Array.isArray(data.frames)
    ? data.frames
    : Array.isArray(data.frameIndexes)
      ? data.frameIndexes
      : Array.isArray(data.indices)
        ? data.indices
        : undefined
  if (!framesValue) return undefined
  const frames = framesValue.flatMap((frame) => {
    const normalized = normalizeFrame(frame)
    return normalized ? [normalized] : []
  })
  if (frames.length === 0) return undefined
  return {
    name,
    frames,
    fps: readNumber(data, ["fps", "frameRate", "frame_rate", "speed"]) ?? 8,
    loop: typeof data.loop === "boolean" ? data.loop : true,
    ...(typeof data.next === "string" ? { next: data.next } : {}),
  }
}

function normalizeFrame(input: unknown): NormalizedPetFrame | undefined {
  if (typeof input === "number" && Number.isInteger(input) && input >= 0) return { type: "index", index: input }
  if (!isRecord(input)) return undefined
  const x = readNumber(input, ["x"])
  const y = readNumber(input, ["y"])
  const width = readNumber(input, ["width", "w"])
  const height = readNumber(input, ["height", "h"])
  if (x === undefined || y === undefined || width === undefined || height === undefined) return undefined
  return { type: "rect", x, y, width, height }
}

function normalizeAliases(input: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(input).flatMap((entry) => (typeof entry[1] === "string" ? [[entry[0], entry[1]] as const] : [])),
  )
}

function normalizeCodexPetShareMetadata(input: Record<string, unknown>): NormalizedCodexPetMetadata | undefined {
  const pet = isRecord(input.pet) ? input.pet : input
  if (typeof pet.spritesheetPath !== "string" && typeof pet.spritesheetUrl !== "string") return undefined

  const validationReport = isRecord(pet.validationReport) ? pet.validationReport : undefined
  if (!validationReport) return normalizePetdexPackageMetadata(pet)

  const cellSize = parseSizePair(typeof validationReport?.cellSize === "string" ? validationReport.cellSize : "")
  const atlasSize = parseSizePair(typeof validationReport?.atlasSize === "string" ? validationReport.atlasSize : "")
  if (!cellSize || !atlasSize) throw new Error("Codex pet registry metadata is missing sprite dimensions.")

  const columns = Math.floor(atlasSize.width / cellSize.width)
  const rows = Math.floor(atlasSize.height / cellSize.height)
  const stateCount = readNumber(validationReport ?? {}, ["statesDetected"]) ?? rows
  if (columns <= 0 || stateCount <= 0) throw new Error("Codex pet registry metadata has invalid sprite dimensions.")

  const stateNames = ["idle", "walk", "run", "sleep", "happy", "sad", "alert", "work", "talk"]
  const animations = Object.fromEntries(
    stateNames.slice(0, Math.min(stateNames.length, stateCount)).map((name, row) => [
      name,
      {
        name,
        frames: Array.from({ length: columns }, (_, column) => ({
          type: "index" as const,
          index: row * columns + column,
        })),
        fps: row === 0 ? 6 : 8,
        loop: true,
      },
    ]),
  )

  return {
    ...(typeof pet.id === "string" ? { version: pet.id } : {}),
    frameWidth: cellSize.width,
    frameHeight: cellSize.height,
    imageWidth: atlasSize.width,
    imageHeight: atlasSize.height,
    scale: 0.35,
    animations,
    aliases: {
      default: "idle",
      normal: "idle",
      stand: "idle",
      sit: "idle",
      "walk-left": "walk",
      walkLeft: "walk",
      left: "walk",
      "walk-right": "walk",
      walkRight: "walk",
      right: "walk",
      working: "work",
      tool: "work",
      thinking: "idle",
      think: "idle",
      listening: "idle",
      listen: "idle",
      waiting: "alert",
      attention: "alert",
      error: "sad",
      angry: "sad",
      responding: "talk",
      speaking: "talk",
      speak: "talk",
      celebrate: "happy",
      success: "happy",
      play: "happy",
    },
  }
}

function normalizePetdexPackageMetadata(pet: Record<string, unknown>): NormalizedCodexPetMetadata | undefined {
  if (typeof pet.spritesheetPath !== "string" && typeof pet.spritesheetUrl !== "string") return undefined

  const columns = 8
  const stateNames = ["idle", "walk", "run", "sleep", "happy", "sad", "alert", "work", "talk"]
  const animations = Object.fromEntries(
    stateNames.map((name, row) => [
      name,
      {
        name,
        frames: Array.from({ length: columns }, (_, column) => ({
          type: "index" as const,
          index: row * columns + column,
        })),
        fps: row === 0 ? 6 : 8,
        loop: true,
      },
    ]),
  )

  return {
    ...(typeof pet.id === "string" ? { version: pet.id } : {}),
    frameWidth: readNumber(pet, ["frameWidth", "frame_width", "width", "spriteWidth"]) ?? 192,
    frameHeight: readNumber(pet, ["frameHeight", "frame_height", "height", "spriteHeight"]) ?? 208,
    imageWidth: readNumber(pet, ["imageWidth", "image_width", "sheetWidth"]) ?? 1536,
    imageHeight: readNumber(pet, ["imageHeight", "image_height", "sheetHeight"]) ?? 1872,
    scale: readNumber(pet, ["scale"]) ?? 0.35,
    animations,
    aliases: {
      default: "idle",
      normal: "idle",
      stand: "idle",
      sit: "idle",
      "walk-left": "walk",
      walkLeft: "walk",
      left: "walk",
      "walk-right": "walk",
      walkRight: "walk",
      right: "walk",
      working: "work",
      tool: "work",
      thinking: "idle",
      think: "idle",
      listening: "idle",
      listen: "idle",
      waiting: "alert",
      attention: "alert",
      error: "sad",
      angry: "sad",
      responding: "talk",
      speaking: "talk",
      speak: "talk",
      celebrate: "happy",
      success: "happy",
      play: "happy",
    },
  }
}

function parseSizePair(input: string) {
  const match = input.match(/^(\d+)x(\d+)$/)
  if (!match?.[1] || !match[2]) return undefined
  return {
    width: Number(match[1]),
    height: Number(match[2]),
  }
}

function readRecord(input: Record<string, unknown>, keys: string[]) {
  return keys.map((key) => input[key]).find((item): item is Record<string, unknown> => isRecord(item))
}

function readNumber(input: Record<string, unknown>, keys: string[]) {
  return keys.map((key) => input[key]).find((item): item is number => typeof item === "number" && Number.isFinite(item))
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input)
}
