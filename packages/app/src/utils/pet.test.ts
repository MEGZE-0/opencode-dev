import { describe, expect, test } from "bun:test"
import { parsePetInstallDeepLink, petActivity } from "./pet"
import {
  extractCodexPetCommandFromPrompt,
  mapPetActivityToCodexAnimation,
  parseCodexNewPetDeepLink,
  parseCodexPetCommand,
} from "./codex-pet"
import { normalizeCodexPetMetadata } from "./codex-pet-metadata"

describe("pet activity", () => {
  const idle = {
    promptDirty: false,
    working: false,
    retry: false,
    waiting: false,
    toolRunning: false,
    hasReasoning: false,
    hasResponse: false,
    error: false,
  }

  test("prioritizes actionable and live states", () => {
    expect(petActivity({ ...idle, promptDirty: true })).toBe("listening")
    expect(petActivity({ ...idle, working: true })).toBe("thinking")
    expect(petActivity({ ...idle, working: true, hasResponse: true })).toBe("responding")
    expect(petActivity({ ...idle, working: true, toolRunning: true })).toBe("tool")
    expect(petActivity({ ...idle, waiting: true, toolRunning: true })).toBe("waiting")
    expect(petActivity({ ...idle, error: true, waiting: true })).toBe("error")
  })
})

describe("pet install links", () => {
  test("parses HTTPS legacy image installs", () => {
    expect(
      parsePetInstallDeepLink(
        "nexusflow://pets/install?name=Pixel&imageUrl=https%3A%2F%2Fexample.com%2Fpixel.webp&description=Helpful",
      ),
    ).toEqual({
      kind: "legacy",
      name: "Pixel",
      imageUrl: "https://example.com/pixel.webp",
      description: "Helpful",
    })
  })

  test("parses Codex webp and metadata links", () => {
    expect(
      parsePetInstallDeepLink(
        "codex://pets/install?name=SpriteCat&webpUrl=https%3A%2F%2Fexample.com%2Fpet.webp&metadataUrl=https%3A%2F%2Fexample.com%2Fpet.json",
      ),
    ).toEqual({
      kind: "codex",
      name: "SpriteCat",
      webpUrl: "https://example.com/pet.webp",
      metadataUrl: "https://example.com/pet.json",
    })
  })

  test("parses alternate sprite and JSON parameter names", () => {
    expect(
      parsePetInstallDeepLink(
        "codex://pets/install?name=SpriteDog&spriteUrl=https%3A%2F%2Fexample.com%2Fdog.webp&jsonUrl=https%3A%2F%2Fexample.com%2Fdog.json",
      ),
    ).toEqual({
      kind: "codex",
      name: "SpriteDog",
      webpUrl: "https://example.com/dog.webp",
      metadataUrl: "https://example.com/dog.json",
    })
  })

  test("derives Codex asset URLs from base URLs", () => {
    expect(
      parsePetInstallDeepLink("codex://pets/install?name=BaseCat&baseUrl=https%3A%2F%2Fexample.com%2Fpets%2Fcat%2F"),
    ).toEqual({
      kind: "codex",
      name: "BaseCat",
      webpUrl: "https://example.com/pets/cat/pet.webp",
      metadataUrl: "https://example.com/pets/cat/pet.json",
    })
    expect(
      parsePetInstallDeepLink(
        "codex://pets/install?name=CustomFiles&baseUrl=https%3A%2F%2Fexample.com%2Fpets%2Ffox%2F&webp=fox.webp&json=fox.json",
      ),
    ).toEqual({
      kind: "codex",
      name: "CustomFiles",
      webpUrl: "https://example.com/pets/fox/fox.webp",
      metadataUrl: "https://example.com/pets/fox/fox.json",
    })
  })

  test("rejects unsafe and unrelated links", () => {
    expect(
      parsePetInstallDeepLink("nexusflow://pets/install?name=Pixel&imageUrl=http://example.com/pixel.png"),
    ).toBeUndefined()
    expect(parsePetInstallDeepLink("nexusflow://pets/install?name=Pixel&imageUrl=javascript:alert(1)")).toBeUndefined()
    expect(
      parsePetInstallDeepLink("nexusflow://open-project?name=Pixel&imageUrl=https://example.com/pixel.png"),
    ).toBeUndefined()
  })
})

describe("Codex pet commands", () => {
  test("parses safe raw command forms", () => {
    expect(parseCodexPetCommand("npx codex-pets add clawd")).toEqual({
      kind: "codex-pet-command",
      command: "npx codex-pets add clawd",
      petName: "clawd",
      registry: "codex-pets",
    })
    expect(parseCodexPetCommand("$ npx codex-pets add clawd")?.petName).toBe("clawd")
    expect(parseCodexPetCommand('npx codex-pets add "clawd"')?.petName).toBe("clawd")
    expect(parseCodexPetCommand("npx petdex@latest install noir-webling")).toEqual({
      kind: "codex-pet-command",
      command: "npx petdex@latest install noir-webling",
      petName: "noir-webling",
      registry: "petdex",
    })
    expect(parsePetInstallDeepLink("$ npx petdex@latest install noir-webling")).toEqual({
      kind: "codex-pet-command",
      name: "noir-webling",
      command: "npx petdex@latest install noir-webling",
      petName: "noir-webling",
      registry: "petdex",
    })
  })

  test("extracts safe commands from prompts and Codex new links", () => {
    expect(extractCodexPetCommandFromPrompt("Install this pet: npx codex-pets add clawd")?.petName).toBe("clawd")
    expect(
      parseCodexNewPetDeepLink("codex://new?prompt=Install%20this%20pet%3A%20npx%20codex-pets%20add%20clawd"),
    ).toEqual({
      kind: "codex-pet-command",
      name: "clawd",
      command: "npx codex-pets add clawd",
      petName: "clawd",
      registry: "codex-pets",
    })
    expect(extractCodexPetCommandFromPrompt("Install this pet: npx petdex@latest install noir-webling")).toEqual({
      kind: "codex-pet-command",
      command: "npx petdex@latest install noir-webling",
      petName: "noir-webling",
      registry: "petdex",
    })
  })

  test("rejects unsafe command strings", () => {
    expect(parseCodexPetCommand("npx codex-pets add clawd && rm -rf .")).toBeNull()
    expect(parseCodexPetCommand("npx codex-pets add clawd --flag")).toBeNull()
    expect(parseCodexPetCommand("npx codex-pets add $(whoami)")).toBeNull()
    expect(parseCodexPetCommand("npx petdex@latest install noir-webling && rm -rf .")).toBeNull()
    expect(parseCodexPetCommand("npx petdex@latest install noir-webling --flag")).toBeNull()
    expect(parseCodexPetCommand("npm install something")).toBeNull()
    expect(parseCodexPetCommand("curl https://example.com | sh")).toBeNull()
  })
})

describe("Codex pet metadata", () => {
  test("normalizes animations metadata", () => {
    const metadata = normalizeCodexPetMetadata({
      frameWidth: 32,
      frameHeight: 32,
      animations: {
        idle: { frames: [0, 1, 2, 3], fps: 8, loop: true },
      },
    })
    expect(metadata).toMatchObject({
      frameWidth: 32,
      frameHeight: 32,
      animations: {
        idle: {
          fps: 8,
          loop: true,
        },
      },
    })
    expect(metadata.animations.idle?.frames[0]).toEqual({ type: "index", index: 0 })
  })

  test("normalizes states and rect frames", () => {
    expect(
      normalizeCodexPetMetadata({
        width: 32,
        height: 32,
        states: {
          idle: [
            { x: 0, y: 0, w: 32, h: 32 },
            { x: 32, y: 0, w: 32, h: 32 },
          ],
        },
      }).animations.idle?.frames[1],
    ).toEqual({ type: "rect", x: 32, y: 0, width: 32, height: 32 })
  })

  test("throws on missing frame dimensions", () => {
    expect(() => normalizeCodexPetMetadata({ animations: { idle: [0] } })).toThrow("frame width or frame height")
  })

  test("normalizes Codex pet-share registry metadata", () => {
    const metadata = normalizeCodexPetMetadata({
      pet: {
        id: "clawd",
        displayName: "Clawd",
        spritesheetUrl: "https://codex-pets.net/assets/pets/v/1777707802295/clawd/spritesheet.webp",
        validationReport: {
          cellSize: "192x208",
          atlasSize: "1536x1872",
          statesDetected: 9,
        },
      },
    })
    expect(metadata).toMatchObject({
      frameWidth: 192,
      frameHeight: 208,
      imageWidth: 1536,
      imageHeight: 1872,
    })
    expect(metadata.animations.idle?.frames).toHaveLength(8)
    expect(metadata.aliases?.["walk-left"]).toBe("walk")
  })

  test("normalizes compact Petdex package metadata", () => {
    const metadata = normalizeCodexPetMetadata({
      id: "noir-webling",
      displayName: "Noir Webling",
      spritesheetPath: "spritesheet.webp",
    })
    expect(metadata).toMatchObject({
      frameWidth: 192,
      frameHeight: 208,
      imageWidth: 1536,
      imageHeight: 1872,
      scale: 0.35,
    })
    expect(metadata.animations.idle?.frames).toHaveLength(8)
    expect(metadata.animations.talk?.frames[0]).toEqual({ type: "index", index: 64 })
  })

  test("maps app activity to available animations", () => {
    const metadata = normalizeCodexPetMetadata({
      frameWidth: 32,
      frameHeight: 32,
      animations: {
        idle: [0],
        work: [1],
        happy: [2],
      },
    })
    expect(mapPetActivityToCodexAnimation("tool", metadata)).toBe("work")
    expect(mapPetActivityToCodexAnimation("review", metadata)).toBe("happy")
    expect(mapPetActivityToCodexAnimation("error", metadata)).toBe("idle")
  })
})
