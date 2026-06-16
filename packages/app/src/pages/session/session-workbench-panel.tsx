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

type QueueItem = {
  id: string
  text: string
  created: number
  state: "queued" | "paused"
}

type AgentLane = {
  name: string
  role: "primary" | "specialist"
  status: "idle" | "queued" | "running" | "error" | "done"
  task: string
  files: string[]
  tools: string[]
  output?: string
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

const personalityPacks = ["Clean", "Professional", "Funny", "Sarcastic", "Serious", "Chaos"]

const preflightItems = [
  { id: "bun", label: "Bun runtime", detail: "Required for builds, hooks, and package scripts." },
  { id: "git", label: "Git repository", detail: "Required for diff, commit, push, and PR flow." },
  { id: "github", label: "GitHub auth", detail: "Required for push, PR, issue triage, and CI explainers." },
  { id: "hooks", label: "Git hooks", detail: "Checks Husky/pre-push and local node bin availability." },
  { id: "packages", label: "Packages", detail: "Checks node_modules and lockfile health." },
  { id: "model", label: "Model provider", detail: "Checks selected provider, model, and agent compatibility." },
  { id: "disk", label: "Disk access", detail: "Checks file read/write access in the project worktree." },
  { id: "terminal", label: "Terminal health", detail: "Checks PTY/session creation and command environment." },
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

function toolFiles(part: Part) {
  if (part.type !== "tool") return []
  const input = "input" in part.state && part.state.input && typeof part.state.input === "object" ? part.state.input : {}
  return ["filePath", "path", "filepath"]
    .map((key) => (key in input && typeof input[key] === "string" ? input[key] : undefined))
    .filter((item): item is string => !!item)
}

function toolOutput(part: Part) {
  if (part.type !== "tool") return undefined
  if (part.state.status === "completed") return part.state.output || part.state.title
  if (part.state.status === "error") return part.state.error
  if (part.state.status === "running") return part.state.title || "Running"
  return "Queued"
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

function diffFile(value: SnapshotFileDiff | VcsFileDiff) {
  return typeof value.file === "string" ? value.file : undefined
}

function diffStatus(value: SnapshotFileDiff | VcsFileDiff) {
  return "status" in value && typeof value.status === "string" ? value.status : "changed"
}

function uniqueStrings(values: string[]) {
  return values.filter((value, index) => values.indexOf(value) === index)
}

function statusTone(status: AgentLane["status"]) {
  if (status === "running") return "bg-warning text-white"
  if (status === "error") return "bg-danger text-white"
  if (status === "done") return "bg-success text-white"
  if (status === "queued") return "bg-accent text-white"
  return "bg-background-stronger text-text-weak"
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
  const [queue, setQueue] = persisted(
    Persist.workspace(sdk.directory, "session-workbench-queue", ["session-workbench-queue.v1"]),
    createStore({
      draft: "",
      items: [] as QueueItem[],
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
  const failedParts = createMemo(() =>
    parts().filter(
      (part) =>
        (part.type === "tool" && part.state.status === "error") ||
        (part.type === "retry" && part.error) ||
        (part.type === "text" && part.text.toLowerCase().includes("failed")),
    ),
  )
  const currentPrimary = createMemo(() => local.agent.current()?.name ?? "project-manager")
  const primaryAgent = createMemo(() => local.agent.current() ?? agentByName(sync.data.agent, currentPrimary()))
  const specialists = createMemo(() =>
    (automaticSpecialists[currentPrimary()] ?? ["coder", "tester", "researcher", "quality-director"])
      .map((name: string) => agentByName(sync.data.agent, name))
      .filter((agent): agent is Agent => !!agent),
  )
  const lineCounts = createMemo(() => countChangedLines(props.diffs()))
  const changedFiles = createMemo(() => props.diffs().map(diffFile).filter((file): file is string => !!file))
  const diffRows = createMemo(() =>
    props
      .diffs()
      .map((diff) => ({
        file: diffFile(diff),
        status: diffStatus(diff),
        additions: diff.additions,
        deletions: diff.deletions,
      }))
      .filter((diff): diff is { file: string; status: string; additions: number; deletions: number } => !!diff.file),
  )
  const qualityReady = createMemo(() => props.diffsReady() && props.reviewCount() > 0)
  const githubState = createMemo(() => {
    if (!sync.data.vcs) return "No Git workspace detected"
    const branch = sync.data.vcs.branch ?? "unknown branch"
    const defaultBranch = sync.data.vcs.default_branch ? `, default ${sync.data.vcs.default_branch}` : ""
    return `Git workspace on ${branch}${defaultBranch}`
  })
  const workSummary = createMemo(() => {
    const toolCount = parts().filter((part) => part.type === "tool").length
    const patchCount = parts().filter((part) => part.type === "patch").length
    const subtaskCount = parts().filter((part) => part.type === "subtask").length
    return `${toolCount} tool calls, ${patchCount} patch events, ${subtaskCount} routed agents`
  })
  const agentLanes = createMemo(() => {
    const toolParts = parts().filter((part): part is Extract<Part, { type: "tool" }> => part.type === "tool")
    const subtaskParts = parts().filter((part): part is Extract<Part, { type: "subtask" }> => part.type === "subtask")
    const recentText = [...parts()].reverse().find((part): part is Extract<Part, { type: "text" }> => part.type === "text")?.text
    const laneNames = uniqueStrings([currentPrimary(), ...subtaskParts.map((part) => part.agent), ...specialists().map((agent) => agent.name)])
    return laneNames.slice(0, 8).map((name) => {
      const assignedSubtasks = subtaskParts.filter((part) => part.agent === name)
      const relatedTools = name === currentPrimary() ? toolParts : []
      const statusValue: AgentLane["status"] = relatedTools.some((part) => part.state.status === "error")
        ? "error"
        : relatedTools.some((part) => part.state.status === "running" || part.state.status === "pending")
          ? "running"
          : assignedSubtasks.length > 0
            ? status() === "idle"
              ? "done"
              : "queued"
            : "idle"
      return {
        name,
        role: name === currentPrimary() ? "primary" : "specialist",
        status: statusValue,
        task:
          assignedSubtasks[assignedSubtasks.length - 1]?.description ??
          (name === currentPrimary() ? recentText?.slice(0, 140) : "Waiting for matching domain work") ??
          "Ready",
        files: uniqueStrings([...relatedTools.flatMap(toolFiles), ...(name === currentPrimary() ? changedFiles().slice(0, 4) : [])]),
        tools: uniqueStrings(relatedTools.map((part) => part.tool)),
        output: relatedTools.findLast((part) => part.state.status === "error" || part.state.status === "completed")
          ? toolOutput(relatedTools.findLast((part) => part.state.status === "error" || part.state.status === "completed")!)
          : undefined,
      } satisfies AgentLane
    })
  })
  const doctor = createMemo(() =>
    preflightItems.map((item) => {
      const ok =
        item.id === "git"
          ? Boolean(sync.data.vcs)
          : item.id === "github"
            ? Boolean(sync.data.vcs)
            : item.id === "model"
              ? Boolean(local.model.current())
              : item.id === "packages"
                ? true
                : item.id === "hooks"
                  ? Boolean(sync.data.vcs)
                  : true
      return { ...item, ok }
    }),
  )
  const failureDebug = createMemo(() =>
    failedParts()
      .slice(-6)
      .map((part) => {
        if (part.type === "tool" && part.state.status === "error") return `${recentAction(part)}\n${part.state.error}`
        if (part.type === "retry") return `${recentAction(part)}\n${part.error.data.message}`
        if (part.type === "text") return `${recentAction(part)}\n${part.text}`
        return recentAction(part)
      })
      .join("\n\n---\n\n"),
  )
  const contextSummary = createMemo(() =>
    [
      `Primary agent: ${currentPrimary()}`,
      `Session status: ${status()}`,
      `Model: ${local.model.current()?.providerID ?? "unknown"}/${local.model.current()?.id ?? "unknown"}`,
      `Changed files: ${changedFiles().length}`,
      `Workbench queue: ${queue.items.length}`,
      `Memory items: ${memory.items.length}`,
      `Enabled automations: ${Object.entries(automation.enabled)
        .filter((entry) => entry[1])
        .map((entry) => entry[0])
        .join(", ") || "none"}`,
      changedFiles().length ? `Files:\n${changedFiles().join("\n")}` : "Files: none",
    ].join("\n"),
  )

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

  const addQueueItem = () => {
    const text = queue.draft.trim()
    if (!text) return
    setQueue("items", (items) => [...items, { id: `${Date.now()}`, text, created: Date.now(), state: "queued" as const }].slice(-20))
    setQueue("draft", "")
  }

  const sendToSessionQueue = (text: string) => {
    window.dispatchEvent(
      new CustomEvent("nexusflow:queue-followup", {
        detail: {
          sessionID: sessionID(),
          text,
        },
      }),
    )
  }

  const queuePrompt = (text: string, title = "Queued prompt") => {
    sendToSessionQueue(text)
    showToast({ title })
  }

  const copyPrompt = (text: string, title = "Copied prompt") => {
    void navigator.clipboard.writeText(text).then(() => showToast({ title }))
  }

  const preflightPrompt = () =>
    "Run Preflight Doctor: check Bun, Git, GitHub auth, hooks, package install, model provider, disk access, and terminal health. Fix safe environment issues and report anything blocked."

  const qualityPrompt = () =>
    "Run a Quality Director pass: review changed files, check tests/typecheck/build, list risks first, and only then summarize."

  const githubFlowPrompt = () =>
    [
      "Run one-click GitHub flow:",
      "1. Run preflight doctor for Bun, Git, hooks, GitHub auth, package install, and typecheck.",
      "2. Summarize changed files with additions/deletions.",
      "3. Commit with a conventional commit title.",
      "4. Push the current branch.",
      "5. Create or prepare a PR summary with validation and risk notes.",
      "6. If anything fails, explain what happened, why, and the exact fix.",
    ].join("\n")

  const failurePrompt = () =>
    [
      "Explain the latest failure:",
      "- What happened",
      "- Why it happened",
      "- Whether it is environment, code, auth, hook, package, or provider related",
      "- Fix automatically if safe",
      "- Re-run the smallest validation command",
      "- Report the exact files and commands involved",
      failureDebug() ? `\nDebug context:\n${failureDebug()}` : "",
    ].join("\n")

  const replayPrompt = () =>
    `Create an Agent Replay for this session. Reconstruct the task timeline, agents used, files touched, tools run, failures, fixes, diffs, validation, and final output.\n\nContext:\n${contextSummary()}`

  const compareAgentsPrompt = () =>
    `Compare two specialist approaches for the next change before applying it. Use one implementation-focused agent and one quality-focused agent, summarize tradeoffs, then recommend the safer path.\n\nContext:\n${contextSummary()}`

  const riskPrompt = () =>
    `Create a release risk meter for the current work. Score low/medium/high, list affected files, blast radius, missing tests, rollback plan, and what must pass before shipping.\n\nContext:\n${contextSummary()}`

  const undoPrompt = () =>
    `Plan a one-click Undo Task rollback for the current session. Identify changed files, reversible edits, risky generated files, commands needed, and validation after rollback. Do not revert without explicit approval.\n\nContext:\n${contextSummary()}`

  const autoDocsPrompt = () =>
    `Generate/update docs from the current changes: PR summary, changelog notes, README usage notes if relevant, validation performed, and migration notes.\n\nContext:\n${contextSummary()}`

  const copyQualityPrompt = () => {
    copyPrompt(qualityPrompt(), "Copied quality prompt")
  }

  const copyGithubFlow = () => copyPrompt(githubFlowPrompt(), "Copied GitHub flow prompt")

  const copyFailureFix = () => copyPrompt(failurePrompt(), "Copied failure explainer prompt")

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

      <div class="max-h-[52vh] overflow-y-auto px-3 py-3 space-y-3">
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
          <Button type="button" size="small" variant="secondary" onClick={copyGithubFlow}>
            GitHub flow
          </Button>
          <Button type="button" size="small" variant="secondary" onClick={() => queuePrompt(failurePrompt(), "Queued failure explainer")}>
            Explain failure
          </Button>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
            <div class="text-10-bold uppercase text-text-weak">Work</div>
            <div class="mt-1 text-13-bold text-text">{workSummary()}</div>
          </div>
          <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
            <div class="text-10-bold uppercase text-text-weak">Diff</div>
            <div class="mt-1 text-13-bold text-text">
              +{lineCounts().additions} <span class="text-danger">-{lineCounts().deletions}</span>
            </div>
          </div>
          <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
            <div class="text-10-bold uppercase text-text-weak">Queue</div>
            <div class="mt-1 text-13-bold text-text">{queue.items.length} prompt{queue.items.length === 1 ? "" : "s"}</div>
          </div>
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
          <div class="flex items-center justify-between gap-2">
            <div class="text-12-bold text-text">Agent Workbench</div>
            <div class="text-11-regular text-text-weak">live lanes</div>
          </div>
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
          <div class="mt-2 grid gap-2">
            <For each={agentLanes()}>
              {(lane) => (
                <div class="rounded-md border border-border-weaker bg-background-base p-2">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="truncate text-12-bold text-text">{titleCase(lane.name)}</div>
                      <div class="text-10-bold uppercase text-text-weak">{lane.role}</div>
                    </div>
                    <div class={`rounded-full px-2 py-0.5 text-10-bold ${statusTone(lane.status)}`}>{lane.status}</div>
                  </div>
                  <div class="mt-1 line-clamp-2 text-11-regular text-text-weak">{lane.task}</div>
                  <Show when={lane.tools.length > 0 || lane.files.length > 0 || lane.output}>
                    <div class="mt-2 grid gap-1 text-11-regular">
                      <Show when={lane.tools.length > 0}>
                        <div class="truncate text-text-weak">Tools: {lane.tools.join(", ")}</div>
                      </Show>
                      <Show when={lane.files.length > 0}>
                        <div class="truncate text-text-weak">Files: {lane.files.join(", ")}</div>
                      </Show>
                      <Show when={lane.output}>
                        <div class="line-clamp-2 text-text-weak">Output: {lane.output}</div>
                      </Show>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between">
            <div class="text-12-bold text-text">Preflight Doctor</div>
            <Button
              type="button"
              size="small"
              variant="ghost"
              onClick={() => queuePrompt(preflightPrompt(), "Queued preflight doctor")}
            >
              Run
            </Button>
          </div>
          <div class="mt-2 grid gap-1">
            <For each={doctor()}>
              {(item) => (
                <div class="flex items-start gap-2 rounded bg-background-base px-2 py-1.5">
                  <div class={`mt-1 size-2 rounded-full ${item.ok ? "bg-success" : "bg-warning"}`} />
                  <div class="min-w-0">
                    <div class="text-12-bold text-text">{item.label}</div>
                    <div class="text-11-regular text-text-weak">{item.detail}</div>
                  </div>
                </div>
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
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(qualityPrompt(), "Queued quality pass")}>
              Run review
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={copyQualityPrompt}>
              Copy prompt
            </Button>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">GitHub Connection Center</div>
          <div class="mt-1 text-12-regular text-text-weak">{githubState()}</div>
          <div class="mt-2 grid grid-cols-2 gap-2">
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
            <Button type="button" size="small" variant="ghost" onClick={copyGithubFlow}>
              Copy flow
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(githubFlowPrompt(), "Queued GitHub flow")}>
              Run flow
            </Button>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between">
            <div class="text-12-bold text-text">Task Queue</div>
            <div class="text-11-regular text-text-weak">Codex-style prompt staging</div>
          </div>
          <div class="mt-2 flex gap-2">
            <input
              class="min-w-0 flex-1 rounded border border-border-weaker bg-background-base px-2 py-1 text-12-regular outline-none focus:border-accent"
              value={queue.draft}
              placeholder="Queue a follow-up prompt..."
              onInput={(event) => setQueue("draft", event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return
                addQueueItem()
              }}
            />
            <Button type="button" size="small" variant="secondary" onClick={addQueueItem}>
              Queue
            </Button>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="small"
              variant="ghost"
              disabled={!queue.items.some((item) => item.state === "queued")}
              onClick={() => {
                const next = queue.items.find((item) => item.state === "queued")
                if (!next) return
                queuePrompt(next.text, "Sent next prompt to session queue")
                setQueue("items", (items) => items.filter((item) => item.id !== next.id))
              }}
            >
              Run next
            </Button>
            <Button
              type="button"
              size="small"
              variant="ghost"
              disabled={!queue.items.some((item) => item.state === "queued")}
              onClick={() => {
                const text = queue.items
                  .filter((item) => item.state === "queued")
                  .map((item, index) => `${index + 1}. ${item.text}`)
                  .join("\n")
                if (!text) return
                queuePrompt(`Run these queued follow-up requests in order:\n${text}`, "Merged prompts into session queue")
                setQueue("items", (items) => items.filter((item) => item.state !== "queued"))
              }}
            >
              Merge queued
            </Button>
          </div>
          <div class="mt-2 space-y-1">
            <For each={queue.items} fallback={<div class="text-12-regular text-text-weak">No queued prompts.</div>}>
              {(item, index) => (
                <div class="rounded bg-background-base px-2 py-1.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 text-12-regular text-text">{item.text}</div>
                    <div class="flex shrink-0 gap-1">
                      <button
                        type="button"
                        class="text-11-regular text-text-weak hover:text-text"
                        onClick={() => setQueue("items", index(), "state", item.state === "queued" ? "paused" : "queued")}
                      >
                        {item.state === "queued" ? "Pause" : "Resume"}
                      </button>
                      <button
                        type="button"
                        class="text-11-regular text-text-weak hover:text-text"
                        onClick={() => {
                          queuePrompt(item.text, "Sent prompt to session queue")
                          setQueue("items", (items) => items.filter((candidate) => candidate.id !== item.id))
                        }}
                      >
                        Run
                      </button>
                      <button
                        type="button"
                        class="text-11-regular text-text-weak hover:text-danger"
                        onClick={() => setQueue("items", (items) => items.filter((candidate) => candidate.id !== item.id))}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <div class="mt-1 text-10-regular text-text-weak">{item.state} - {new Date(item.created).toLocaleTimeString()}</div>
                </div>
              )}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between">
            <div class="text-12-bold text-text">Failure Explainer</div>
            <Show when={failedParts().length > 0}>
              <div class="text-11-bold text-danger">{failedParts().length} issue{failedParts().length === 1 ? "" : "s"}</div>
            </Show>
          </div>
          <Show when={failedParts().length > 0} fallback={<div class="mt-1 text-12-regular text-text-weak">No failures detected in this session.</div>}>
            <div class="mt-2 space-y-1">
              <For each={failedParts().slice(-3).reverse()}>
                {(part) => (
                  <div class="rounded bg-background-base px-2 py-1.5">
                    <div class="text-12-bold text-text">{recentAction(part)}</div>
                    <div class="line-clamp-2 text-11-regular text-text-weak">
                      {part.type === "tool" && part.state.status === "error"
                        ? part.state.error
                        : part.type === "retry"
                          ? part.error.data.message
                          : part.type === "text"
                            ? part.text
                            : "Failure detected"}
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(failurePrompt(), "Queued failure fix")}>
              Fix
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => copyPrompt(failureDebug() || "No failures detected.", "Copied debug info")}>
              Copy debug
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
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="small"
              variant="ghost"
              onClick={() =>
                queuePrompt(
                  `Learn from this session. Extract durable project rules, commands, mistakes to avoid, architecture notes, and update AGENTS.md or project memory only where useful.\n\nContext:\n${contextSummary()}`,
                  "Queued session learning",
                )
              }
            >
              Learn session
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => copyPrompt(contextSummary(), "Copied context")}>
              Copy context
            </Button>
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
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button type="button" size="small" variant="ghost" onClick={props.openChangedFiles}>
              Open +/- diff
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={props.openAllFiles}>
              Open IDE tree
            </Button>
            <Button
              type="button"
              size="small"
              variant="ghost"
              disabled={changedFiles().length === 0}
              onClick={() => copyPrompt(changedFiles().join("\n") || "No changed files.", "Copied changed files")}
            >
              Copy files
            </Button>
            <Button
              type="button"
              size="small"
              variant="ghost"
              disabled={changedFiles().length === 0}
              onClick={() =>
                queuePrompt(
                  `Review these changed files and leave risks, bugs, and missing validation first:\n${changedFiles().join("\n")}`,
                  "Queued changed-file review",
                )
              }
            >
              Ask review
            </Button>
          </div>
          <Show when={diffRows().length > 0}>
            <div class="mt-2 max-h-36 overflow-y-auto rounded bg-background-base p-2 text-11-regular text-text-weak">
              <For each={diffRows().slice(0, 16)}>
                {(diff) => (
                  <button
                    type="button"
                    class="grid w-full grid-cols-[1fr_auto] items-center gap-2 rounded px-1 py-1 text-left hover:bg-background-stronger"
                    onClick={props.openChangedFiles}
                  >
                    <span class="min-w-0">
                      <span class="mr-1 rounded-full border border-border-weaker px-1.5 py-0.5 text-10-bold uppercase text-text-weak">
                        {diff.status}
                      </span>
                      <span class="truncate align-middle text-text">{diff.file}</span>
                    </span>
                    <span class="shrink-0 text-10-bold">
                      <span class="text-success">+{diff.additions}</span>{" "}
                      <span class="text-danger">-{diff.deletions}</span>
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Pet Command Center</div>
          <div class="mt-1 text-12-regular text-text-weak">
            Health recovery is active. The pet can reload itself if hidden, crashed, or unresponsive.
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2 text-11-regular">
            <div class="rounded bg-background-base px-2 py-1.5 text-text-weak">Behavior: thinking, tools, approval, error, done, idle</div>
            <div class="rounded bg-background-base px-2 py-1.5 text-text-weak">Guard rails: taskbar and monitor work-area clamp</div>
            <div class="rounded bg-background-base px-2 py-1.5 text-text-weak">Performance: lower motion when cursor/device feels laggy</div>
            <div class="rounded bg-background-base px-2 py-1.5 text-text-weak">Menu: right-click pet settings and selection</div>
          </div>
          <div class="mt-2 flex flex-wrap gap-1">
            <For each={personalityPacks}>
              {(pack) => <span class="rounded-full border border-border-weaker bg-background-base px-2 py-1 text-11-regular text-text">{pack}</span>}
            </For>
          </div>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="flex items-center justify-between gap-2">
            <div class="text-12-bold text-text">Context Inspector</div>
            <Button type="button" size="small" variant="ghost" onClick={() => copyPrompt(contextSummary(), "Copied context inspector")}>
              Copy
            </Button>
          </div>
          <pre class="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded bg-background-base p-2 text-11-regular text-text-weak">
            {contextSummary()}
          </pre>
        </div>

        <div class="rounded-md border border-border-weaker bg-background-stronger p-2">
          <div class="text-12-bold text-text">Advanced Controls</div>
          <div class="mt-2 grid gap-1 text-12-regular text-text-weak">
            <div>Agent Replay: reconstruct tools, diffs, file reads, and final output from this timeline.</div>
            <div>Compare Agents: queue two specialist prompts and review both outputs before applying.</div>
            <div>Risk Meter: combine changed files, test state, errors, and scope into release risk.</div>
            <div>Undo Task: use session diffs and snapshots to reverse a completed run.</div>
            <div>Auto Docs: generate README/changelog/PR notes from changed files.</div>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(replayPrompt(), "Queued agent replay")}>
              Replay
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(compareAgentsPrompt(), "Queued agent comparison")}>
              Compare
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(riskPrompt(), "Queued risk meter")}>
              Risk
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(undoPrompt(), "Queued undo plan")}>
              Undo plan
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => queuePrompt(autoDocsPrompt(), "Queued auto docs")}>
              Auto docs
            </Button>
            <Button type="button" size="small" variant="ghost" onClick={() => props.openChangedFiles()}>
              Review diff
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
