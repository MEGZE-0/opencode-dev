import { createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js"
import { getAnimation, type NormalizedCodexPetMetadata, type NormalizedPetAnimation } from "@/utils/codex-pet-metadata"

const imageCache = new Map<string, Promise<HTMLImageElement>>()
const visibleFrameCache = new Map<string, boolean>()
let visibilityCanvas: HTMLCanvasElement | undefined

export function CodexPetSprite(props: {
  webpUrl: string
  metadata: NormalizedCodexPetMetadata
  animationName: string
  motionEnabled: boolean
  maxFps?: number
  scale?: number
  alt: string
  flipX?: boolean
  class?: string
}) {
  const [image, setImage] = createSignal<HTMLImageElement | undefined>()
  const [frameIndex, setFrameIndex] = createSignal(0)
  const [error, setError] = createSignal<string | undefined>()
  let canvas: HTMLCanvasElement | undefined
  let raf: number | undefined
  let last = 0

  const animation = createMemo(
    () => getAnimation(props.metadata, props.animationName) ?? firstAnimation(props.metadata),
  )
  const scale = createMemo(() => props.scale ?? props.metadata.scale ?? 1)
  const frame = createMemo(() => animation()?.frames[frameIndex()] ?? animation()?.frames[0])
  const rect = createMemo(() => {
    const current = frame()
    if (!current) return undefined
    if (current.type === "rect") return current
    const width = props.metadata.frameWidth
    const height = props.metadata.frameHeight
    const sheetWidth = image()?.naturalWidth ?? props.metadata.imageWidth ?? width
    const columns = Math.max(1, Math.floor(sheetWidth / width))
    return {
      type: "rect" as const,
      x: (current.index % columns) * width,
      y: Math.floor(current.index / columns) * height,
      width,
      height,
    }
  })
  const canvasStyle = createMemo<JSX.CSSProperties>(() => {
    const current = rect()
    const width = Math.max(1, Math.round((current?.width ?? props.metadata.frameWidth) * scale()))
    const height = Math.max(1, Math.round((current?.height ?? props.metadata.frameHeight) * scale()))
    return {
      width: `${width}px`,
      height: `${height}px`,
      display: "block",
      "image-rendering": "pixelated",
      transform: props.flipX ? "scaleX(-1)" : undefined,
    }
  })

  createEffect(() => {
    setError(undefined)
    void getImage(props.webpUrl)
      .then(setImage)
      .catch(() => setError("Pet sprite image could not be loaded."))
  })

  createEffect(() => {
    props.animationName
    const frameCount = animation()?.frames.length ?? 1
    setFrameIndex((index) => index % frameCount)
    last = performance.now()
  })

  createEffect(() => {
    const target = canvas
    const current = rect()
    const source = image()
    if (!target || !current || !source) return
    if (current.x + current.width > source.naturalWidth || current.y + current.height > source.naturalHeight) return
    if (!hasVisibleFrame(props.webpUrl, source, current)) return

    const width = Math.max(1, Math.round(current.width * scale()))
    const height = Math.max(1, Math.round(current.height * scale()))
    const context = target.getContext("2d")
    if (!context) return

    if (target.width !== width) target.width = width
    if (target.height !== height) target.height = height
    context.imageSmoothingEnabled = false
    context.clearRect(0, 0, width, height)
    context.drawImage(source, current.x, current.y, current.width, current.height, 0, 0, width, height)
  })

  createEffect(() => {
    if (raf !== undefined) cancelAnimationFrame(raf)
    raf = undefined
    const current = animation()
    if (!props.motionEnabled || !current || current.frames.length <= 1) return

    const tick = (now: number) => {
      const frameDuration = 1000 / Math.max(1, Math.min(current.fps, props.maxFps ?? current.fps))
      if (now - last >= frameDuration) {
        setFrameIndex((index) => nextFrameIndex(current, index))
        last = now
      }
      if (!current.loop && frameIndex() >= current.frames.length - 1) return
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  })

  onCleanup(() => {
    if (raf !== undefined) cancelAnimationFrame(raf)
  })

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={error() ? `${props.alt}: ${error()}` : props.alt}
      class={props.class ?? ""}
      style={canvasStyle()}
    />
  )
}

function nextFrameIndex(animation: NormalizedPetAnimation, index: number) {
  if (index + 1 < animation.frames.length) return index + 1
  if (animation.loop) return 0
  return index
}

function firstAnimation(metadata: NormalizedCodexPetMetadata) {
  return Object.values(metadata.animations)[0]
}

function getImage(url: string) {
  const existing = imageCache.get(url)
  if (existing) return existing
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("Image loading is not available."))
      return
    }
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Image failed to load."))
    image.referrerPolicy = "no-referrer"
    image.src = url
  })
  imageCache.set(url, promise)
  return promise
}

function hasVisibleFrame(
  url: string,
  image: HTMLImageElement,
  rect: { x: number; y: number; width: number; height: number },
) {
  const key = `${url}:${rect.x}:${rect.y}:${rect.width}:${rect.height}`
  const cached = visibleFrameCache.get(key)
  if (cached !== undefined) return cached

  visibilityCanvas ??= document.createElement("canvas")
  if (visibilityCanvas.width !== rect.width) visibilityCanvas.width = rect.width
  if (visibilityCanvas.height !== rect.height) visibilityCanvas.height = rect.height

  const context = visibilityCanvas.getContext("2d", { willReadFrequently: true })
  if (!context) return true
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, rect.width, rect.height)
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
  const visible = hasVisiblePixels(context, rect.width, rect.height)
  visibleFrameCache.set(key, visible)
  return visible
}

function hasVisiblePixels(context: CanvasRenderingContext2D, width: number, height: number) {
  try {
    const data = context.getImageData(0, 0, width, height).data
    const stride = Math.max(4, Math.floor(data.length / 512 / 4) * 4)
    for (let index = 3; index < data.length; index += stride) {
      if (data[index] > 8) return true
    }
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 8) return true
    }
    return false
  } catch {
    return true
  }
}
