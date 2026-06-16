import { describe, expect, test } from "bun:test"
import { AgentScheduler } from "../../src/agent/scheduler"
import { ModelID, ProviderID } from "../../src/provider/schema"

describe("AgentScheduler", () => {
  test("does not route ordinary single prompts", () => {
    expect(
      AgentScheduler.plan({
        text: "Fix the failing typecheck in the app package.",
        agent: "general",
        background: true,
      }),
    ).toEqual([])
  })

  test("routes explicit parallel task lists", () => {
    const plan = AgentScheduler.plan({
      text: [
        "Run these in parallel:",
        "- Inspect the config loading path",
        "- Review the app theme stylesheet",
      ].join("\n"),
      agent: "general",
      background: true,
      model: {
        providerID: ProviderID.make("test"),
        modelID: ModelID.make("model"),
      },
    })

    expect(plan).toHaveLength(2)
    expect(plan[0]?.background).toBe(true)
    expect(plan[0]?.agent).toBe("general")
    expect(plan[0]?.model?.providerID).toBe(ProviderID.make("test"))
    expect(plan.map((task) => task.description)).toEqual([
      "inspect the config loading path",
      "review the app theme stylesheet",
    ])
  })

  test("routes orchestrator prompts to available specialists", () => {
    const plan = AgentScheduler.plan({
      text: "Fix the React settings page, repair the Vite build, and run the frontend tests.",
      agent: "project-manager",
      availableAgents: [
        "project-manager",
        "react-specialist",
        "vite-specialist",
        "testing-frontend",
        "ui-designer",
        "general",
      ],
      background: true,
    })

    expect(plan.map((task) => task.agent)).toEqual([
      "react-specialist",
      "testing-frontend",
      "vite-specialist",
      "ui-designer",
    ])
    expect(plan.every((task) => task.background === true)).toBe(true)
  })

  test("keeps routed specialists foreground when background support is disabled", () => {
    const plan = AgentScheduler.plan({
      text: "Fix the React settings page and run the frontend tests.",
      agent: "project-manager",
      availableAgents: ["project-manager", "react-specialist", "testing-frontend", "general"],
      background: false,
    })

    expect(plan.map((task) => task.agent)).toEqual(["react-specialist", "testing-frontend"])
    expect(plan.every((task) => task.background === false)).toBe(true)
  })

  test("falls back when a routed specialist is unavailable", () => {
    const plan = AgentScheduler.plan({
      text: "Fix the React settings page.",
      agent: "project-manager",
      availableAgents: ["project-manager", "general"],
      background: true,
    })

    expect(plan).toHaveLength(1)
    expect(plan[0]?.agent).toBe("general")
  })

  test("does not route casual github mentions to the GitHub specialist", () => {
    const plan = AgentScheduler.plan({
      text: "Open the project under D:\\github\\MyWork and fix the session bug.",
      agent: "project-manager",
      availableAgents: ["project-manager", "github-specialist", "general"],
      background: true,
    })

    expect(plan.map((task) => task.agent)).not.toContain("github-specialist")
  })

  test("routes explicit GitHub work to the GitHub specialist", () => {
    const plan = AgentScheduler.plan({
      text: "Fix the GitHub Actions workflow and check the pull request labels.",
      agent: "project-manager",
      availableAgents: ["project-manager", "github-specialist", "general"],
      background: true,
    })

    expect(plan.map((task) => task.agent)).toContain("github-specialist")
  })

  test("splits enhancement-style parallel requests", () => {
    const plan = AgentScheduler.plan({
      text: "Run these in parallel: enhance the UI, improve performance, and debug the frontend tests.",
      agent: "project-manager",
      availableAgents: ["project-manager", "ui-designer", "performance-specialist", "testing-frontend", "general"],
      background: false,
    })

    expect(plan.map((task) => task.agent)).toEqual(["ui-designer", "performance-specialist", "testing-frontend"])
    expect(plan.every((task) => task.background === false)).toBe(true)
  })

  test("does not route GitHub connection complaints to the GitHub specialist", () => {
    const plan = AgentScheduler.plan({
      text: "GitHub is not connected to my account, explain how to connect it.",
      agent: "project-manager",
      availableAgents: ["project-manager", "github-specialist", "general"],
      background: true,
    })

    expect(plan.map((task) => task.agent)).not.toContain("github-specialist")
  })
})
