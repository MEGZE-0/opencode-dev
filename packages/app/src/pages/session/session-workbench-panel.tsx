import { For, Match, Show, Switch, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { Button } from "@nexusflow/ui/button"
import { showToast } from "@nexusflow/ui/toast"
import type { Agent, Part, SnapshotFileDiff, VcsFileDiff } from "@nexusflow/sdk/v2/client"
import { useCommand } from "@/context/command"
import { useLocal } from "@/context/local"
import { useSDK } from "@/context/sdk"
import { useSync } from "@/context/sync"
import { Persist, persisted } from "@/utils/persist"

type WorkbenchMemory = {
  id: string
  text: string
  created: number
}

type Automation = {
  id: string
  title: string
  detail: string
}

const automaticSpecialists: Record<string, string[]> = {
  "project-manager": [
    "frontend-engineer",
    "nodejs-specialist",
    "testing-frontend",
    "performance-engineer",
    "quality-director",
  ],
  planner: ["strategist", "researcher", "tester", "quality-director"],
  reporter: ["copywriter", "spellcheck", "quality-director"],
  "quality-director": ["tester", "security-specialist", "performance-engineer", "accessibility-specialist"],
  triage: ["github-specialist", "duplicate-pr", "security-specialist"],
}

const automationRecipes: Automation[] = [
  {
    id: "review-after-run",
    title: "Review changed files after every run",
    detail: "Open the visual diff and approval checklist before the final answer.",
  },
  {
    id: "auto-quality",
    title: "Quality Director pass",
    detail: "Ask the quality-director pattern to inspect risks, missing tests, and user-facing regressions.",
  },
  {
    id: "agent-routing",
    title: "Smart specialist routing",
    detail: "Prefer domain specialists automatically when the request mentions frontend, backend, SEO, GitHub, or deploy work.",
  },
  {
    id: "github-readiness",
    title: "GitHub readiness check",
    detail: "Warn when GitHub work needs a token, remote, issue number, or PR context before routing.",
  },
]

function titleCase(value: string) {
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function partTime(part: Part) {
  if (part.type === "text") return part.time?.start ?? 0
  if (part.type === "reasoning") return part.time.start
  if (part.type === "retry") return part.time.created
  return 0
}

function toolStatus(part: Part) {
  if (part.type !== "tool") return
  switch (part.state.status) {
    case "pending":
      return "Queued"
    case "running":
      return "Running"
    case "completed":
      return "Done"
    case "error":
      return "Error"
  }
}

function toolTitle(part: Part) {
  if (part.type !== "tool") return titleCase(part.type)
  const input = "input" in part.state && part.state.input && typeof part.state.input === "object" ? part.state.input : {}
  const file =
    "filePath" in input && typeof input.filePath === "string"
      ? input.filePath
      : "path" in input && typeof input.path === "string"
        ? input.path
        : undefined
  return file ? `${titleCase(part.tool)} ${file}` : titleCase(part.tool)
}

function recentAction(part: Part) {
  if (part.type === "tool") return `${toolStatus(part) ?? "Tool"}: ${toolTitle(part)}`
  if (part.type === "patch") return `Patch: ${part.files.length} file${part.files.length === 1 ? "" : "s"}`
  if (part.type === "subtask") return `Agent: ${part.agent}`
  if (part.type === "agent") return `Primary agent switched to ${part.name}`
  if (part.type === "reasoning") return "Reasoning"
  if (part.type === "text") return "Writing response"
  return titleCase(part.type)
}

function countChangedLines(diffs: (SnapshotFileDiff | VcsFileDiff)[]) {
  return diffs.reduce(
    (acc, diff) => ({
      additions: acc.additions + diff.additions,
      deletions: acc.deletions + diff.deletions,
    }),
    { additions: 0, deletions: 0 },
  )
}

function agentByName(agents: Agent[], name: string) {
  return agents.find((agent) => agent.name === name)
}

export function SessionWorkbenchPanel(props: {
  sessionID: () => string | undefined
  diffs: () => (SnapshotFileDiff | VcsFileDiff)[]
  reviewCount: () => number
  diffsReady: () => boolean
  openReviewPanel: () => void
  openChangedFiles: () => void
  openAllFiles: () => void
}) {
  const sdk = useSDK()
  const sync = useSync()
  const local = useLocal()
  const command = useCommand()
  const [memory, setMemory] = persisted(
    Persist.workspace(sdk.directory, "session-workbench-memory", ["session-workbench-memory.v1"]),
    createStore({
      draft: "",
      items: [] as WorkbenchMemory[],
    }),
  )
  const [automation, setAutomation] = persisted(
    Persist.workspace(sdk.directory, "session-workbench-automation", ["session-workbench-automation.v1"]),
    createStore({
      enabled: {} as Record<string, boolean>,
    }),
  )

  const sessionID = createMemo(() => props.sessionID())
  const status = createMemo(() => (sessionID() ? sync.data.session_status[sessionID()!]?.type : "idle") ?? "idle")
  const messages = createMemo(() => (sessionID() ? (sync.data.message[sessionID()!] ?? []) : []))
  const parts = createMemo(() => messages().flatMap((message) => sync.data.part[message.id] ?? []))
  const timeline = createMemo(() =>
    parts()
      .filter((part) =>
        part.type === "tool" ||
        part.type === "patch" ||
        part.type === "subtask" ||
        part.type === "agent" ||
        part.type === "reasoning" ||
        part.type === "text",
      )
      .slice(-8)
      .reverse(),
  )
  const runningTools = createMemo(() =>
    parts().filter((part) => part.type === "tool" && (part.state.status === "running" || part.state.status === "pending")),
  )
  const currentPrimary = createMemo(() => local.agent.current()?.name ?? "project-manager")
  const primaryAgent = createMemo(() => local.agent.current() ?? agentByName(sync.data.agent, currentPrimary()))
  const specialists = createMemo(() =>
    (automaticSpecialists[currentPrimary()] ?? ["coder", "tester", "researcher", "quality-director"])
      .map((name: string) => agentByName(sync.data.agent, name))
      .filter((agent): agent is Agent => !!agent),
  )
  const lineCounts = createMemo(() => countChangedLines(props.diffs()))
  const qualityReady = createMemo(() => props.diffsReady() && props.reviewCount() > 0)
  const githubState = createMemo(() => {
    if (!sync.data.vcs) return "No Git workspace detected"
    const branch = sync.data.vcs.branch ?? "unknown branch"
    const defaultBranch = sync.data.vcs.default_branch ? `, default ${sync.data.vcs.default_branch}` : ""
    return `Git workspace on ${branch}${defaultBranch}`
  })

  command.register("session.workbench", () => [
    {
      id: "workbench.review",
      title: "Open Workbench Review",
      category: "Workbench",
      onSelect: () => props.openReviewPanel(),
    },
    {
      id: "workbench.changedFiles",
      title: "Open Changed Files",
      category: "Workbench",
      onSelect: () => props.openChangedFiles(),
    },
    {
      id: "workbench.allFiles",
      title: "Open Project Files",
      category: "Workbench",
      onSelect: () => props.openAllFiles(),
    },
    {
      id: "workbench.copyGithubCommand",
      title: "Copy GitHub Setup Command",
      category: "Workbench",
      onSelect: () => {
        void navigator.clipboard.writeText("setx GITHUB_TOKEN <your-token>")
        showToast({ title: "Copied GitHub token command" })
      },
    },
  ])

  const addMemory = () => {
    const text = memory.draft.trim()
    if (!text) return
    setMemory("items", (items) => [{ id: `${Date.now()}`, text, created: Date.now() }, ...items].slice(0, 12))
    setMemory("draft", "")
  }

  const copyQualityPrompt = () => {
    const prompt =
      "Run a Quality Director pass: review changed files, check tests/typecheck/build, list risks first, and only then summarize."
    void navigator.clipboard.writeText(prompt).then(() => showToast({ title: "Copied quality prompt" }))
  }

  return (
    <section class="nexusflow-workbench mx-3 mt-3 mb-2 rounded-lg border border-border-weaker bg-background-base shadow-sm overflow-hidden">
      <style>{`
        .nexusflow-workbench {
          color: #18181b;
          background: #ffffff;
        }
        .nexusflow-workbench .text-text,
        .nexusflow-workbench .text-text-base,
        .nexusflow-workbench .text-text-strong {
          color: #18181b !important;
        }
        .nexusflow-workbench .text-text-weak,
        .nexusflow-workbench .text-text-weaker {
          color: #52525b !important;
        }
        .nexusflow-workbench .bg-background-base {
          background: #ffffff !important;
        }
        .nexusflow-workbench .bg-background-stronger,
        .nexusflow-workbench .bg-background-weak {
          background: #fafafa !important;
        }
        .nexusflow-workbench input,
        .nexusflow-workbench button {
          color: #18181b;
        }
      `}</style>
      <div class="flex items-center justify-between gap-3 border-b border-border-weaker px-3 py-2">
        <div>
          <div class="text-13-bold text-text">NexusFlow Workbench</div>
          <div class="text-11-regular text-text-weak">IDE, agents, quality, memory, automation, and approval controls</div>
        </div>
        <div
          class="rounded-full px-2 py-0.5 text-11-bold"
          classList={{
            "bg-success/10 text-success": status() === "idle",
            "bg-warning/10 text-warning": status() !== "idle",
          }}
        >
          {status() === "idle" ? "Ready" : "Working"}
        </div>
      </div>

      <div class="max-h-[42vh] overflow-y-auto px-3 py-3 space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <Button type="button" size="small" variant="secondary" onClick={props.openAllFiles}>
            Files
          </Button>
          <Button type="button" size="small" variant="secondary" onClick={props.openChangedFiles}>
            Visual diff
          </Button>
          <Button type="button" size="small" variant="secondary" onClick={copyQualityPrompt}>
            Quality pass
          </Button>
          <Button type="button" size="small" variant="secondary" onClick={props.openReviewPanel}>
            Approval
          </Button>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between gap-2">
            <div class="text-12-bold text-text">Live work timeline</div>
            <Show when={runningTools().length > 0}>
              <div class="text-11-bold text-warning">{runningTools().length} running</div>
            </Show>
          </div>
          <div class="mt-2 space-y-1">
            <Show when={timeline().length > 0} fallback={<div class="text-12-regular text-text-weak">No work events yet.</div>}>
              <For each={timeline()}>
                {(part) => (
                  <div class="flex items-start gap-2 rounded bg-background-base px-2 py-1.5">
                    <div class="mt-1 size-1.5 rounded-full bg-accent" />
                    <div class="min-w-0">
                      <div class="truncate text-12-regular text-text">{recentAction(part)}</div>
                      <Show when={partTime(part) > 0}>
                        <div class="text-10-regular text-text-weak">{new Date(partTime(part)).toLocaleTimeString()}</div>
                      </Show>
                    </div>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Agent Army Dashboard</div>
          <div class="mt-1 rounded bg-background-base px-2 py-1.5">
            <div class="text-12-bold text-text">{titleCase(currentPrimary())}</div>
            <div class="line-clamp-2 text-11-regular text-text-weak">
              {primaryAgent()?.description ?? "Primary orchestration agent for this session."}
            </div>
          </div>
          <div class="mt-2 text-11-bold text-text-weak">Automatic specialists under this primary</div>
          <div class="mt-1 flex flex-wrap gap-1">
            <For each={specialists()} fallback={<span class="text-12-regular text-text-weak">No specialists configured.</span>}>
              {(agent) => (
                <span class="rounded-full border border-border-weaker bg-background-base px-2 py-1 text-11-regular text-text">
                  {titleCase(agent.name)}
                </span>
              )}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between">
            <div class="text-12-bold text-text">Quality Director</div>
            <div class="text-11-bold text-text-weak">
              +{lineCounts().additions} -{lineCounts().deletions}
            </div>
          </div>
          <div class="mt-2 space-y-1 text-12-regular">
            <div class={qualityReady() ? "text-success" : "text-text-weak"}>
              {qualityReady() ? "Ready for visual diff review" : "Waiting for changed files"}
            </div>
            <div class={status() === "idle" ? "text-success" : "text-warning"}>
              {status() === "idle" ? "Session idle, approval is safe" : "Agent is still working"}
            </div>
            <div class="text-text-weak">Use this before finish: tests/typecheck, review risks, then summarize.</div>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">GitHub Connection Center</div>
          <div class="mt-1 text-12-regular text-text-weak">{githubState()}</div>
          <div class="mt-2 flex gap-2">
            <Button
              type="button"
              size="small"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText("setx GITHUB_TOKEN <your-token>")
                showToast({ title: "Copied GitHub token command" })
              }}
            >
              Copy token setup
            </Button>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Project Memory</div>
          <div class="mt-2 flex gap-2">
            <input
              class="min-w-0 flex-1 rounded border border-border-weaker bg-background-base px-2 py-1 text-12-regular outline-none focus:border-accent"
              value={memory.draft}
              placeholder="Save a project rule, preference, or decision..."
              onInput={(event) => setMemory("draft", event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return
                addMemory()
              }}
            />
            <Button type="button" size="small" variant="secondary" onClick={addMemory}>
              Add
            </Button>
          </div>
          <div class="mt-2 space-y-1">
            <For each={memory.items.slice(0, 4)} fallback={<div class="text-12-regular text-text-weak">No memory saved yet.</div>}>
              {(item) => (
                <div class="group flex items-start justify-between gap-2 rounded bg-background-base px-2 py-1.5">
                  <div class="min-w-0 text-12-regular text-text">{item.text}</div>
                  <button
                    type="button"
                    class="text-11-regular text-text-weak hover:text-danger"
                    onClick={() => setMemory("items", (items) => items.filter((candidate) => candidate.id !== item.id))}
                  >
                    Remove
                  </button>
                </div>
              )}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Automation Mode</div>
          <div class="mt-2 space-y-1">
            <For each={automationRecipes}>
              {(recipe) => (
                <label class="flex items-start gap-2 rounded bg-background-base px-2 py-1.5">
                  <input
                    type="checkbox"
                    class="mt-0.5"
                    checked={automation.enabled[recipe.id] === true}
                    onChange={(event) => setAutomation("enabled", recipe.id, event.currentTarget.checked)}
                  />
                  <span>
                    <span class="block text-12-bold text-text">{recipe.title}</span>
                    <span class="block text-11-regular text-text-weak">{recipe.detail}</span>
                  </span>
                </label>
              )}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Visual Diff + Approval</div>
          <Switch>
            <Match when={props.reviewCount() > 0}>
              <div class="mt-1 text-12-regular text-text-weak">
                {props.reviewCount()} changed file{props.reviewCount() === 1 ? "" : "s"} ready for inspection.
              </div>
            </Match>
            <Match when={!props.diffsReady()}>
              <div class="mt-1 text-12-regular text-text-weak">Loading review data...</div>
            </Match>
            <Match when={true}>
              <div class="mt-1 text-12-regular text-text-weak">No changed files yet.</div>
            </Match>
          </Switch>
        </div>
      </div>
    </section>
  )
}
