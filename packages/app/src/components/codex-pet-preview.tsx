import { CodexPetSprite } from "./codex-pet-sprite"
import type { NormalizedCodexPetMetadata } from "@/utils/codex-pet-metadata"
import { mapPetActivityToCodexAnimation } from "@/utils/codex-pet"

export function CodexPetPreview(props: {
  name: string
  webpUrl: string
  metadata: NormalizedCodexPetMetadata
  motion: boolean
  size?: "small" | "large" | "medium"
}) {
  return (
    <div
      classList={{
        "flex items-center justify-center overflow-hidden bg-surface-raised-base": true,
        "size-8 rounded-lg": props.size === "small",
        "size-11 rounded-lg": props.size === "large",
        "size-20 rounded-2xl": !props.size || props.size === "medium",
      }}
    >
      <CodexPetSprite
        webpUrl={props.webpUrl}
        metadata={props.metadata}
        animationName={mapPetActivityToCodexAnimation("idle", props.metadata)}
        motionEnabled={props.motion}
        alt={props.name}
      />
    </div>
  )
}
