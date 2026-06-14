import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"

const root = resolve(import.meta.dir, "../..")

describe("desktop bundled NexusFlow config", () => {
  test("packages both agent directories", async () => {
    const config = await Bun.file(resolve(root, "electron-builder.config.ts")).text()
    expect(config).toContain('from: "../../.opencode/agent/"')
    expect(config).toContain('from: "../../.opencode/agents/"')
  })

  test("defaults to the project manager", async () => {
    expect(await Bun.file(resolve(root, "resources/nexusflow-config/nexusflow.json")).json()).toMatchObject({
      default_agent: "project-manager",
    })
  })
})
