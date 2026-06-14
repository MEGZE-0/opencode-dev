import { describe, expect, test } from "bun:test"
import { parsePetInstallDeepLink, petActivity } from "./pet"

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
  test("parses HTTPS image installs", () => {
    expect(
      parsePetInstallDeepLink(
        "nexusflow://pets/install?name=Pixel&imageUrl=https%3A%2F%2Fexample.com%2Fpixel.webp&description=Helpful",
      ),
    ).toEqual({
      name: "Pixel",
      imageUrl: "https://example.com/pixel.webp",
      description: "Helpful",
    })
  })

  test("accepts portable Codex pet links", () => {
    expect(
      parsePetInstallDeepLink("codex://pets/install?name=Codexy&imageUrl=https%3A%2F%2Fexample.com%2Fcodexy.gif"),
    ).toEqual({
      name: "Codexy",
      imageUrl: "https://example.com/codexy.gif",
    })
  })

  test("rejects insecure and unrelated links", () => {
    expect(
      parsePetInstallDeepLink("nexusflow://pets/install?name=Pixel&imageUrl=http://example.com/pixel.png"),
    ).toBeUndefined()
    expect(
      parsePetInstallDeepLink("nexusflow://open-project?name=Pixel&imageUrl=https://example.com/pixel.png"),
    ).toBeUndefined()
  })
})
