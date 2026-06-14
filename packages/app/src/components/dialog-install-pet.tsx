import { Button } from "@nexusflow/ui/button"
import { useDialog } from "@nexusflow/ui/context/dialog"
import { Dialog } from "@nexusflow/ui/dialog"
import { useSettings } from "@/context/settings"

export function DialogInstallPet(props: { pet: { name: string; imageUrl: string; description?: string } }) {
  const dialog = useDialog()
  const settings = useSettings()

  return (
    <Dialog title="Add companion pet" description="Preview this image-only pet before adding it to NexusFlow.">
      <div class="flex flex-col gap-4 px-2">
        <div class="flex items-center gap-4 rounded-lg border border-border-weak-base bg-surface-base p-4">
          <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-raised-base">
            <img
              src={props.pet.imageUrl}
              alt={props.pet.name}
              class="size-full object-contain p-1"
              referrerpolicy="no-referrer"
            />
          </div>
          <div class="min-w-0">
            <div class="truncate text-16-medium text-text-strong">{props.pet.name}</div>
            <div class="mt-1 text-13-regular text-text-weak">{props.pet.description ?? "A custom companion pet."}</div>
            <div class="mt-2 truncate text-11-regular text-text-weaker">{props.pet.imageUrl}</div>
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => dialog.close()}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              settings.appearance.pet.install(props.pet)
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
