import { For, Match, Show, Switch, createEffect, createMemo, onCleanup, onMount, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { createMediaQuery } from "@solid-primitives/media"
import { Tabs } from "@nexusflow/ui/tabs"
import { IconButton } from "@nexusflow/ui/icon-button"
import { Button } from "@nexusflow/ui/button"
import { TooltipKeybind } from "@nexusflow/ui/tooltip"
import { ResizeHandle } from "@nexusflow/ui/resize-handle"
import { Mark } from "@nexusflow/ui/logo"
import { DragDropProvider, DragDropSensors, DragOverlay, SortableProvider, closestCenter } from "@thisbeyond/solid-dnd"
import type { DragEvent } from "@thisbeyond/solid-dnd"
import type { SnapshotFileDiff, VcsFileDiff } from "@nexusflow/sdk/v2"
import { ConstrainDragYAxis, getDraggableId } from "@/utils/solid-dnd"
import { useDialog } from "@nexusflow/ui/context/dialog"
import { showToast } from "@nexusflow/ui/toast"

import FileTree from "@/components/file-tree"
import { SessionContextUsage } from "@/components/session-context-usage"
import { SessionContextTab, SortableTab, FileVisual } from "@/components/session"
import { EditorTabs, type EditorFile } from "@/components/editor/editor-tabs"
import { useCommand } from "@/context/command"
import { useFile, type SelectedLineRange } from "@/context/file"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { useSettings } from "@/context/settings"
import { useSync } from "@/context/sync"
import { createFileTabListSync } from "@/pages/session/file-tab-scroll"
import { FileTabContent } from "@/pages/session/file-tabs"
import { createOpenSessionFileTab, createSessionTabs, getTabReorderIndex, type Sizing } from "@/pages/session/helpers"
import { setSessionHandoff } from "@/pages/session/handoff"
import { useSessionLayout } from "@/pages/session/session-layout"
import { SessionWorkbenchPanel } from "@/pages/session/session-workbench-panel"

type RenderDiff = (SnapshotFileDiff & { file: string }) | VcsFileDiff

function renderDiff(value: SnapshotFileDiff | VcsFileDiff): value is RenderDiff {
  return typeof value.file === "string"
}

function escapeHtml(input: string) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function fileEditorMessage(input: unknown): input is {
  source: "nexusflow-file-editor"
  type: "save"
  id: string
  path: string
  content: string
} {
  if (!input || typeof input !== "object") return false
  const data = input as Record<string, unknown>
  return (
    data.source === "nexusflow-file-editor" &&
    data.type === "save" &&
    typeof data.id === "string" &&
    typeof data.path === "string" &&
    typeof data.content === "string"
  )
}

export function SessionSidePanel(props: {
  canReview: () => boolean
  diffs: () => (SnapshotFileDiff | VcsFileDiff)[]
  diffsReady: () => boolean
  empty: () => string
  hasReview: () => boolean
  reviewCount: () => number
  reviewPanel: () => JSX.Element
  activeDiff?: string
  focusReviewDiff: (path: string) => void
  reviewSnap: boolean
  size: Sizing
}) {
  const layout = useLayout()
  const settings = useSettings()
  const sync = useSync()
  const file = useFile()
  const language = useLanguage()
  const command = useCommand()
  const dialog = useDialog()
  const { sessionKey, tabs, view, params } = useSessionLayout()

  const isDesktop = createMediaQuery("(min-width: 768px)")
  const shown = createMemo(() => true)

  const reviewOpen = createMemo(() => isDesktop() && view().reviewPanel.opened())
  const fileOpen = createMemo(() => isDesktop() && shown() && (layout.fileTree.opened() || reviewOpen()))
  const open = createMemo(() => reviewOpen() || fileOpen())
  const reviewTab = createMemo(() => isDesktop())
  const panelWidth = createMemo(() => {
    if (!open()) return "0px"
    if (reviewOpen()) return `calc(100% - ${layout.session.width()}px)`
    return `${layout.fileTree.width()}px`
  })
  const treeWidth = createMemo(() => (fileOpen() ? `${layout.fileTree.width()}px` : "0px"))

  const diffs = createMemo(() => props.diffs().filter(renderDiff))
  const diffFiles = createMemo(() => diffs().map((d) => d.file))
  const kinds = createMemo(() => {
    const merge = (a: "add" | "del" | "mix" | undefined, b: "add" | "del" | "mix") => {
      if (!a) return b
      if (a === b) return a
      return "mix" as const
    }

    const normalize = (p: string) => p.replaceAll("\\\\", "/").replace(/\/+$/, "")

    const out = new Map<string, "add" | "del" | "mix">()
    for (const diff of diffs()) {
      const file = normalize(diff.file)
      const kind = diff.status === "added" ? "add" : diff.status === "deleted" ? "del" : "mix"

      out.set(file, kind)

      const parts = file.split("/")
      for (const [idx] of parts.slice(0, -1).entries()) {
        const dir = parts.slice(0, idx + 1).join("/")
        if (!dir) continue
        out.set(dir, merge(out.get(dir), kind))
      }
    }
    return out
  })

  const empty = (msg: string) => (
    <div class="h-full flex flex-col">
      <div class="h-6 shrink-0" aria-hidden />
      <div class="flex-1 pb-64 flex items-center justify-center text-center">
        <div class="text-12-regular text-text-weak">{msg}</div>
      </div>
    </div>
  )

  const nofiles = createMemo(() => {
    const state = file.tree.state("")
    if (!state?.loaded) return false
    return file.tree.children("").length === 0
  })

  const normalizeTab = (tab: string) => {
    if (!tab.startsWith("file://")) return tab
    return file.tab(tab)
  }

  const openReviewPanel = () => {
    if (!view().reviewPanel.opened()) view().reviewPanel.open()
  }

  const openTab = createOpenSessionFileTab({
    normalizeTab,
    openTab: tabs().open,
    pathFromTab: file.pathFromTab,
    loadFile: file.load,
    openReviewPanel,
    setActive: tabs().setActive,
  })

  const tabState = createSessionTabs({
    tabs,
    pathFromTab: file.pathFromTab,
    normalizeTab,
    review: reviewTab,
    hasReview: props.canReview,
  })
  const contextOpen = tabState.contextOpen
  const openedTabs = tabState.openedTabs
  const activeTab = tabState.activeTab
  const activeFileTab = tabState.activeFileTab

  const fileTreeTab = () => layout.fileTree.tab()

  createEffect(() => {
    if (!fileOpen()) return
    if (!props.diffsReady()) return
    if (props.reviewCount() > 0) return
    if (fileTreeTab() !== "changes") return
    layout.fileTree.setTab("all")
  })

  const setFileTreeTabValue = (value: string) => {
    if (value !== "changes" && value !== "all") return
    layout.fileTree.setTab(value)
  }

  const showAllFiles = () => {
    if (fileTreeTab() !== "changes") return
    layout.fileTree.setTab("all")
  }

  const openFileInEditor = (path: string) => {
    openTab(file.tab(path))
  }

  const openFileInWindow = async (path: string) => {
    await file.load(path)
    const content = file.get(path)?.content?.content ?? ""
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const win = window.open("", `nexusflow-file-${id}`, "popup=yes,width=1040,height=760,resizable=yes,scrollbars=no")
    if (!win) {
      showToast({ variant: "error", title: "Could not open file window", description: "Popup was blocked." })
      return
    }
    win.document.open()
    win.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(path)}</title>
          <style>
            html, body { width: 100%; height: 100%; margin: 0; background: #0f1115; color: #f4f4f5; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
            body { display: flex; flex-direction: column; overflow: hidden; }
            header { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid #27272a; background: #18181b; }
            .path { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 650; }
            .hint { color: #a1a1aa; font-size: 12px; }
            button { border: 1px solid #3f3f46; border-radius: 7px; background: #27272a; color: #f4f4f5; padding: 6px 10px; font-weight: 650; cursor: pointer; }
            button:hover { background: #3f3f46; }
            textarea { flex: 1; width: 100%; resize: none; box-sizing: border-box; border: 0; outline: none; padding: 16px; background: #0f1115; color: #f4f4f5; font: 13px/1.55 "JetBrainsMono Nerd Font Mono", "Fira Code", Consolas, monospace; tab-size: 2; white-space: pre; }
            footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; border-top: 1px solid #27272a; background: #18181b; color: #a1a1aa; font-size: 12px; }
          </style>
        </head>
        <body>
          <header>
            <div class="path">${escapeHtml(path)}</div>
            <div class="hint">Ctrl+S save, Ctrl+C copy selection</div>
            <button id="copy">Copy all</button>
            <button id="save">Save</button>
          </header>
          <textarea id="editor" spellcheck="false">${escapeHtml(content)}</textarea>
          <footer>
            <span id="status">Ready</span>
            <span>NexusFlow file editor</span>
          </footer>
          <script>
            const editor = document.getElementById("editor")
            const status = document.getElementById("status")
            const save = () => {
              status.textContent = "Saving..."
              window.opener?.postMessage({
                source: "nexusflow-file-editor",
                type: "save",
                id: ${JSON.stringify(id)},
                path: ${JSON.stringify(path)},
                content: editor.value,
              }, "*")
            }
            document.getElementById("save").addEventListener("click", save)
            document.getElementById("copy").addEventListener("click", async () => {
              await navigator.clipboard.writeText(editor.value)
              status.textContent = "Copied full file"
            })
            window.addEventListener("message", (event) => {
              const data = event.data
              if (!data || data.source !== "nexusflow-file-editor" || data.id !== ${JSON.stringify(id)}) return
              status.textContent = data.type === "saved" ? "Saved" : data.message || "Save failed"
            })
            window.addEventListener("keydown", (event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                event.preventDefault()
                save()
              }
            })
            editor.focus()
          </script>
        </body>
      </html>`)
    win.document.close()
  }

  onMount(() => {
    const onMessage = (event: MessageEvent) => {
      if (!fileEditorMessage(event.data)) return
      const source = event.source as WindowProxy | null
      void file
        .save(event.data.path, event.data.content)
        .then(() => source?.postMessage({ source: "nexusflow-file-editor", type: "saved", id: event.data.id }, "*"))
        .catch((error) => {
          const message = error instanceof Error ? error.message : "Save failed"
          source?.postMessage({ source: "nexusflow-file-editor", type: "error", id: event.data.id, message }, "*")
        })
    }
    window.addEventListener("message", onMessage)
    onCleanup(() => window.removeEventListener("message", onMessage))
  })

  const openChangedFiles = () => {
    const paths = diffFiles()
    if (paths.length === 0) return
    openReviewPanel()
    layout.fileTree.open()
    layout.fileTree.setTab("changes")
    for (const path of paths) {
      const tab = file.tab(path)
      tabs().open(tab)
      void file.load(path)
    }
    tabs().setActive(file.tab(paths[0]!))
  }

  const [store, setStore] = createStore({
    activeDraggable: undefined as string | undefined,
  })

  const handleDragStart = (event: unknown) => {
    const id = getDraggableId(event)
    if (!id) return
    setStore("activeDraggable", id)
  }

  const handleDragOver = (event: DragEvent) => {
    const { draggable, droppable } = event
    if (!draggable || !droppable) return

    const currentTabs = tabs().all()
    const toIndex = getTabReorderIndex(currentTabs, draggable.id.toString(), droppable.id.toString())
    if (toIndex === undefined) return
    tabs().move(draggable.id.toString(), toIndex)
  }

  const handleDragEnd = () => {
    setStore("activeDraggable", undefined)
  }

  createEffect(() => {
    if (!file.ready()) return

    setSessionHandoff(sessionKey(), {
      files: tabs()
        .all()
        .reduce<Record<string, SelectedLineRange | null>>((acc, tab) => {
          const path = file.pathFromTab(tab)
          if (!path) return acc

          const selected = file.selectedLines(path)
          acc[path] =
            selected && typeof selected === "object" && "start" in selected && "end" in selected
              ? (selected as SelectedLineRange)
              : null

          return acc
        }, {}),
    })
  })

  return (
    <Show when={isDesktop() && !(settings.general.newLayoutDesigns() && !params.id)}>
      <aside
        id="review-panel"
        aria-label={language.t("session.panel.reviewAndFiles")}
        aria-hidden={!open()}
        inert={!open()}
        class="relative min-w-0 h-full flex shrink-0 overflow-hidden bg-background-base"
        classList={{
          "pointer-events-none": !open(),
          "transition-[width] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] motion-reduce:transition-none":
            !props.size.active() && !props.reviewSnap,
        }}
        style={{ width: panelWidth() }}
      >
        <Show when={open()}>
          <div class="size-full flex border-l border-border-weaker-base">
            <div
              aria-hidden={!reviewOpen()}
              inert={!reviewOpen()}
              class="relative min-w-0 h-full flex-1 overflow-hidden bg-background-base"
              classList={{
                "pointer-events-none": !reviewOpen(),
              }}
            >
              <div class="size-full min-w-0 h-full bg-background-base">
                <DragDropProvider
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                  onDragOver={handleDragOver}
                  collisionDetector={closestCenter}
                >
                  <DragDropSensors />
                  <ConstrainDragYAxis />
                  <Tabs value={activeTab()} onChange={openTab}>
                    <div class="sticky top-0 shrink-0 flex">
                      <Tabs.List
                        ref={(el: HTMLDivElement) => {
                          const stop = createFileTabListSync({ el, contextOpen })
                          onCleanup(stop)
                        }}
                      >
                        <Show when={reviewTab() && props.canReview()}>
                          <Tabs.Trigger value="review">
                            <div class="flex items-center gap-1.5">
                              <div>{language.t("session.tab.review")}</div>
                              <Show when={props.hasReview()}>
                                <div>{props.reviewCount()}</div>
                              </Show>
                            </div>
                          </Tabs.Trigger>
                        </Show>
                        <Show when={contextOpen()}>
                          <Tabs.Trigger
                            value="context"
                            closeButton={
                              <TooltipKeybind
                                title={language.t("common.closeTab")}
                                keybind={command.keybind("tab.close")}
                                placement="bottom"
                                gutter={10}
                              >
                                <IconButton
                                  icon="close-small"
                                  variant="ghost"
                                  class="h-5 w-5"
                                  onClick={() => tabs().close("context")}
                                  aria-label={language.t("common.closeTab")}
                                />
                              </TooltipKeybind>
                            }
                            hideCloseButton
                            onMiddleClick={() => tabs().close("context")}
                          >
                            <div class="flex items-center gap-2">
                              <SessionContextUsage variant="indicator" />
                              <div>{language.t("session.tab.context")}</div>
                            </div>
                          </Tabs.Trigger>
                        </Show>
                        <div class="bg-background-stronger h-full shrink-0 sticky right-0 z-10 flex items-center justify-center pr-3">
                          <TooltipKeybind
                            title={language.t("command.file.open")}
                            keybind={command.keybind("file.open")}
                            class="flex items-center"
                          >
                            <IconButton
                              icon="plus-small"
                              variant="ghost"
                              iconSize="large"
                              class="!rounded-md"
                              onClick={() => {
                                void import("@/components/dialog-select-file").then((x) => {
                                  dialog.show(() => <x.DialogSelectFile mode="files" onOpenFile={showAllFiles} />)
                                })
                              }}
                              aria-label={language.t("command.file.open")}
                            />
                          </TooltipKeybind>
                        </div>
                      </Tabs.List>
                    </div>

                    <Show when={reviewTab() && props.canReview()}>
                      <Tabs.Content value="review" class="flex flex-col h-full overflow-hidden contain-strict">
                        <Show when={reviewOpen() && activeTab() === "review"}>{props.reviewPanel()}</Show>
                      </Tabs.Content>
                    </Show>

                    <Tabs.Content value="empty" class="flex flex-col h-full overflow-hidden contain-strict">
                      <Show when={activeTab() === "empty"}>
                        <div class="relative pt-2 flex-1 min-h-0 overflow-hidden">
                          <div class="h-full px-6 pb-42 -mt-4 flex flex-col items-center justify-center text-center gap-6">
                            <Mark class="w-14 opacity-10" />
                            <div class="text-14-regular text-text-weak max-w-56">
                              {language.t("session.files.selectToOpen")}
                            </div>
                          </div>
                        </div>
                      </Show>
                    </Tabs.Content>

                    <Show when={contextOpen()}>
                      <Tabs.Content value="context" class="flex flex-col h-full overflow-hidden contain-strict">
                        <Show when={activeTab() === "context"}>
                          <div class="relative pt-2 flex-1 min-h-0 overflow-hidden">
                            <SessionContextTab />
                          </div>
                        </Show>
                      </Tabs.Content>
                    </Show>

                    <Show when={activeFileTab()}>
                      <div
                        class="flex flex-col h-full overflow-hidden contain-strict bg-background-base z-10"
                        style={{ display: activeFileTab() ? "flex" : "none" }}
                      >
                        <EditorTabs
                          files={
                            openedTabs()
                              .map((t) => {
                                const p = file.pathFromTab(t)
                                if (!p) return null
                                const state = file.get(p)
                                return {
                                  path: p,
                                  content: state?.content?.content || "",
                                  dirty: state?.saving ?? false,
                                }
                              })
                              .filter(Boolean) as EditorFile[]
                          }
                          activePath={activeFileTab() ? file.pathFromTab(activeFileTab()!) : undefined}
                          onSave={async (f) => {
                            await file.save(f.path, f.content)
                          }}
                          onCopyPath={(path) => {
                            void navigator.clipboard.writeText(path).then(() => {
                              showToast({ title: "Copied file path" })
                            })
                          }}
                          onCopyContent={(editorFile) => {
                            void navigator.clipboard.writeText(editorFile.content).then(() => {
                              showToast({ title: "Copied file content" })
                            })
                          }}
                          onTabSelect={(path) => {
                            tabs().setActive(file.tab(path))
                          }}
                          onTabClose={(path) => {
                            tabs().close(file.tab(path))
                          }}
                        />
                      </div>
                    </Show>
                  </Tabs>
                  <DragOverlay>
                    <Show when={store.activeDraggable} keyed>
                      {(tab) => {
                        const path = file.pathFromTab(tab)
                        return (
                          <div data-component="tabs-drag-preview">
                            <Show when={path}>{(p) => <FileVisual active path={p()} />}</Show>
                          </div>
                        )
                      }}
                    </Show>
                  </DragOverlay>
                </DragDropProvider>
              </div>
            </div>

            <Show when={shown()}>
              <div
                id="file-tree-panel"
                aria-hidden={!fileOpen()}
                inert={!fileOpen()}
                class="relative min-w-0 h-full shrink-0 overflow-hidden"
                classList={{
                  "pointer-events-none": !fileOpen(),
                  "transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] motion-reduce:transition-none":
                    !props.size.active(),
                }}
                style={{ width: treeWidth() }}
              >
                <div
                  class="h-full flex flex-col overflow-hidden group/filetree"
                  classList={{ "border-l border-border-weaker-base": reviewOpen() }}
                >
                  <Tabs
                    variant="pill"
                    value={fileTreeTab()}
                    onChange={setFileTreeTabValue}
                    class="h-full"
                    data-scope="filetree"
                  >
                    <SessionWorkbenchPanel
                      sessionID={() => params.id}
                      diffs={props.diffs}
                      reviewCount={props.reviewCount}
                      diffsReady={props.diffsReady}
                      openReviewPanel={openReviewPanel}
                      openChangedFiles={openChangedFiles}
                      openAllFiles={() => {
                        layout.fileTree.open()
                        layout.fileTree.setTab("all")
                      }}
                    />
                    <Tabs.List>
                      <Tabs.Trigger value="changes" class="flex-1" classes={{ button: "w-full" }}>
                        {props.reviewCount()}{" "}
                        {language.t(
                          props.reviewCount() === 1 ? "session.review.change.one" : "session.review.change.other",
                        )}
                      </Tabs.Trigger>
                      <Tabs.Trigger value="all" class="flex-1" classes={{ button: "w-full" }}>
                        {language.t("session.files.all")}
                      </Tabs.Trigger>
                    </Tabs.List>
                    <Tabs.Content value="changes" class="bg-background-stronger px-3 py-0">
                      <Switch>
                        <Match when={props.hasReview() || !props.diffsReady()}>
                          <Show
                            when={props.diffsReady()}
                            fallback={
                              <div class="px-2 py-2 text-12-regular text-text-weak">
                                {language.t("common.loading")}
                                {language.t("common.loading.ellipsis")}
                              </div>
                            }
                          >
                            <div class="sticky top-0 z-10 flex items-center gap-2 bg-background-stronger py-2">
                              <Button
                                type="button"
                                size="small"
                                variant="ghost"
                                icon="code"
                                class="flex-1 justify-center"
                                onClick={openChangedFiles}
                              >
                                Open changed files
                              </Button>
                              <Button
                                type="button"
                                size="small"
                                variant="ghost"
                                icon="review"
                                onClick={openReviewPanel}
                              >
                                Review
                              </Button>
                            </div>
                            <FileTree
                              path=""
                              class="pb-3"
                              allowed={diffFiles()}
                              kinds={kinds()}
                              draggable={false}
                              active={props.activeDiff}
                              onFileClick={(node) => {
                                openFileInEditor(node.path)
                                void openFileInWindow(node.path)
                              }}
                            />
                          </Show>
                        </Match>
                      </Switch>
                    </Tabs.Content>
                    <Tabs.Content value="all" class="bg-background-stronger px-3 py-0">
                      <Switch>
                        <Match when={nofiles()}>{empty(language.t("session.files.empty"))}</Match>
                        <Match when={true}>
                          <FileTree
                            path=""
                            class="pt-3"
                            modified={diffFiles()}
                            kinds={kinds()}
                            onFileClick={(node) => {
                              openTab(file.tab(node.path))
                              void openFileInWindow(node.path)
                            }}
                          />
                        </Match>
                      </Switch>
                    </Tabs.Content>
                  </Tabs>
                </div>
                <Show when={fileOpen()}>
                  <div onPointerDown={() => props.size.start()}>
                    <ResizeHandle
                      direction="horizontal"
                      edge="start"
                      size={layout.fileTree.width()}
                      min={200}
                      max={480}
                      onResize={(width) => {
                        props.size.touch()
                        layout.fileTree.resize(width)
                      }}
                    />
                  </div>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </aside>
    </Show>
  )
}
