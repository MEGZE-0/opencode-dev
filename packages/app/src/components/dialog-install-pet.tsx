import { Button } from "@nexusflow/ui/button"
import { useDialog } from "@nexusflow/ui/context/dialog"
import { Dialog } from "@nexusflow/ui/dialog"
import { TextField } from "@nexusflow/ui/text-field"
import { For, Match, Show, Switch, createMemo, createResource, createSignal } from "solid-js"
import { useSettings, type CustomPetInput } from "@/context/settings"
import { CodexPetPreview } from "./codex-pet-preview"
import { isValidPetAssetUrl, type ParsedPetInstallLink } from "@/utils/pet"
import { loadCodexPetFromInstallLink } from "@/utils/codex-pet"

export function DialogInstallPet(props: { pet: ParsedPetInstallLink }) {
  const dialog = useDialog()
  const settings = useSettings()
  const [request, setRequest] = createSignal(props.pet)
  const [manualWebpUrl, setManualWebpUrl] = createSignal("")
  const [manualMetadataUrl, setManualMetadataUrl] = createSignal("")
  const [loaded] = createResource(request, loadCodexPetFromInstallLink)
  const loadedPet = createMemo<CustomPetInput | undefined>(() => loaded())
  const metadata = createMemo(() => {
    const pet = loadedPet()
    if (!pet || pet.kind !== "codex") return undefined
    return pet.metadata
  })
  const command = createMemo(() => (props.pet.kind === "codex-pet-command" ? props.pet : undefined))
  const canLoadManual = createMemo(() => isValidPetAssetUrl(manualWebpUrl()) && isValidPetAssetUrl(manualMetadataUrl()))
  const loadManual = () => {
    if (!canLoadManual()) return
    setRequest({
      kind: "codex",
      name: props.pet.name ?? (command()?.petName || "Custom pet"),
      ...(props.pet.description ? { description: props.pet.description } : {}),
      webpUrl: new URL(manualWebpUrl()).href,
      metadataUrl: new URL(manualMetadataUrl()).href,
    })
  }

  return (
    <Dialog title="Add companion pet" description="Preview this companion before adding it to NexusFlow.">
      <div class="flex flex-col gap-4 px-2">
        <Show when={command()}>
          {(item) => (
            <div class="rounded-lg border border-border-weak-base bg-surface-base p-3">
              <div class="text-12-medium text-text-strong">Detected Codex pet command</div>
              <div class="mt-1 truncate font-mono text-11-regular text-text-weak">{item().command}</div>
              <div class="mt-1 text-11-regular text-text-weaker">Pet name: {item().petName}</div>
            </div>
          )}
        </Show>

        <Switch>
          <Match when={loaded.loading}>
            <div class="rounded-lg border border-border-weak-base bg-surface-base p-4 text-13-regular text-text-weak">
              Loading pet metadata...
            </div>
          </Match>
          <Match when={loaded.error}>
            <div class="flex flex-col gap-3 rounded-lg border border-border-weak-base bg-surface-base p-4">
              <div>
                <div class="text-13-medium text-text-strong">Could not prepare this pet</div>
                <div class="mt-1 text-12-regular text-text-weak">{String(loaded.error?.message ?? loaded.error)}</div>
              </div>
              <Show when={command()}>
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <TextField
                    label="WebP URL"
                    value={manualWebpUrl()}
                    onChange={setManualWebpUrl}
                    placeholder="https://example.com/pet.webp"
                    spellcheck={false}
                    autocapitalize="off"
                  />
                  <TextField
                    label="Metadata URL"
                    value={manualMetadataUrl()}
                    onChange={setManualMetadataUrl}
                    placeholder="https://example.com/pet.json"
                    spellcheck={false}
                    autocapitalize="off"
                  />
                  <div class="sm:col-span-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="small"
                      disabled={!canLoadManual()}
                      onClick={loadManual}
                    >
                      Preview manual assets
                    </Button>
                  </div>
                </div>
              </Show>
            </div>
          </Match>
          <Match when={loadedPet()}>
            {(pet) => (
              <div class="flex flex-col gap-3">
                <div class="flex items-center gap-4 rounded-lg border border-border-weak-base bg-surface-base p-4">
                  <Show
                    when={pet().kind === "codex" && metadata()}
                    fallback={
                      <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-raised-base">
                        <img
                          src={legacyImageUrl(pet())}
                          alt={pet().name}
                          class="size-full object-contain p-1"
                          referrerpolicy="no-referrer"
                        />
                      </div>
                    }
                  >
                    {(data) => (
                      <CodexPetPreview
                        name={pet().name}
                        webpUrl={codexWebpUrl(pet())}
                        metadata={data()}
                        motion={settings.appearance.pet.motion()}
                      />
                    )}
                  </Show>
                  <div class="min-w-0">
                    <div class="truncate text-16-medium text-text-strong">{pet().name}</div>
                    <div class="mt-1 text-13-regular text-text-weak">
                      {pet().description ?? "A custom companion pet."}
                    </div>
                    <div class="mt-2 truncate text-11-regular text-text-weaker">
                      {codexWebpUrl(pet()) || legacyImageUrl(pet())}
                    </div>
                  </div>
                </div>
                <Show when={metadata()}>
                  {(data) => (
                    <div class="rounded-lg border border-border-weak-base bg-surface-base p-3">
                      <div class="text-12-medium text-text-strong">
                        Sprite metadata: {data().frameWidth}x{data().frameHeight},{" "}
                        {Object.keys(data().animations).length} animations
                      </div>
                      <div class="mt-2 flex flex-wrap gap-1">
                        <For each={Object.keys(data().animations).slice(0, 16)}>
                          {(name) => (
                            <span class="rounded bg-surface-raised-base px-1.5 py-0.5 text-11-regular text-text-weak">
                              {name}
                            </span>
                          )}
                        </For>
                      </div>
                      <div class="mt-2 truncate text-11-regular text-text-weaker">{codexMetadataUrl(pet())}</div>
                    </div>
                  )}
                </Show>
              </div>
            )}
          </Match>
        </Switch>

        <div class="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => dialog.close()}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!loadedPet() || loaded.loading || !!loaded.error}
            onClick={() => {
              const pet = loadedPet()
              if (!pet) return
              settings.appearance.pet.install(pet)
              dialog.close()
            }}
          >
            Add pet
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function legacyImageUrl(pet: CustomPetInput) {
  if (pet.kind === "codex") return ""
  return pet.imageUrl
}

function codexWebpUrl(pet: CustomPetInput) {
  if (pet.kind !== "codex") return ""
  return pet.webpUrl
}

function codexMetadataUrl(pet: CustomPetInput) {
  if (pet.kind !== "codex") return ""
  return pet.metadataUrl ?? ""
}
