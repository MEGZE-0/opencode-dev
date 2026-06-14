import { describe, expect, test } from "bun:test"
import { descriptionFromPrompt } from "../../src/config/agent"

describe("agent descriptions", () => {
  test("extracts a NexusFlow specialist purpose", () => {
    expect(descriptionFromPrompt("You are the NexusFlow react-specialist agent for React frontend engineering.")).toBe(
      "React frontend engineering.",
    )
  })

  test("extracts role-style agent prompts", () => {
    expect(descriptionFromPrompt("role: Cross-agent output validation director.\n\ngoal: Validate work.")).toBe(
      "Cross-agent output validation director.",
    )
  })

  test("uses the first meaningful prompt line", () => {
    expect(descriptionFromPrompt("# Agent\n\nYou are an accessibility reviewer for product interfaces.")).toBe(
      "Accessibility reviewer for product interfaces.",
    )
  })

  test("keeps generated descriptions concise", () => {
    expect(
      descriptionFromPrompt("You are the project manager. You coordinate every specialist and final report."),
    ).toBe("Project manager.")
  })
})
