You are editing my NexusFlow app. I want you to transform the current Companion Pet feature into a true Codex Pet clone with maximum compatibility with actual Codex/vscode-pets-style pets.

Do not make a superficial change. The current implementation is only a static image/SVG with CSS transform animations. I want a real sprite-driven pet system that can load a `.webp` sprite sheet plus a companion `.json` metadata file, animate frames based on state, move around, and install pets from Codex-style deep links.

## Current project context

The existing files are:

* `packages/app/src/components/pet-companion.tsx`
* `packages/app/src/utils/pet.ts`
* `packages/app/src/context/settings.tsx`
* `packages/app/src/components/dialog-install-pet.tsx`
* `packages/app/src/pages/layout.tsx`

Current behavior:

* `pet-companion.tsx` renders one static SVG fallback or one `<img>`.
* It is positioned above the prompt box with something like:

```tsx
class="pointer-events-none absolute bottom-[calc(100%+10px)] right-3 z-20 flex items-end gap-2"
```

* It uses CSS `@keyframes` transform animations such as float, shake, pulse, alert, and think.
* `PetDefinition` currently stores simple data like `{ id, name, description, imageUrl, accent }`.
* `utils/pet.ts` calculates `PetActivity`:

```ts
type PetActivity =
  | "idle"
  | "listening"
  | "thinking"
  | "tool"
  | "responding"
  | "waiting"
  | "retry"
  | "error"
  | "review";
```

* `parsePetInstallDeepLink()` currently supports simple install links like:

```text
codex://pets/install?name=MyPet&imageUrl=https://...&description=...
nexusflow://pets/install?name=MyPet&imageUrl=https://...&description=...
```

* `context/settings.tsx` stores pet settings under `appearance.pet`.
* `dialog-install-pet.tsx` previews a single static image before adding the pet to settings.

## High-level goal

Implement a real Codex-compatible pet system with:

1. `.webp` sprite sheet rendering.
2. `.json` metadata parsing and normalization.
3. Frame-based animation.
4. Pet state mapping from app `PetActivity` to Codex pet animation states.
5. Wandering/movement/idle behavior.
6. Hover/click interaction.
7. Free positioning or bottom-of-screen positioning like Codex/vscode-pets.
8. Installation from Codex-style links that provide both `.webp` and `.json`.
9. Backward compatibility with existing simple `imageUrl` pets.
10. Robust error handling and migration for existing user settings.

## First step: inspect existing code

Before modifying anything, inspect these files and match the existing framework, coding style, settings APIs, SolidJS conventions, imports, stores, and component patterns:

* `packages/app/src/components/pet-companion.tsx`
* `packages/app/src/utils/pet.ts`
* `packages/app/src/context/settings.tsx`
* `packages/app/src/components/dialog-install-pet.tsx`
* `packages/app/src/pages/layout.tsx`

Do not assume exact APIs. Adapt the implementation to the actual codebase.

Also search the repo for:

* Existing pet settings usage.
* Existing deep link handling.
* Existing local storage/settings migration patterns.
* Existing animation/timer utilities.
* Existing modal/dialog conventions.
* Existing image URL validation utilities.
* Existing tests or typecheck scripts.

## Important compatibility requirement

Actual Codex pet JSON schemas may vary. Do not hard-code one brittle schema without a normalizer.

Implement a normalization layer that accepts likely Codex/vscode-pets-style metadata formats and converts them into one internal format.

Create an internal normalized type similar to:

```ts
export type NormalizedPetFrame =
  | {
      type: "index";
      index: number;
    }
  | {
      type: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
    };

export type NormalizedPetAnimation = {
  name: string;
  frames: NormalizedPetFrame[];
  fps: number;
  loop: boolean;
  next?: string;
};

export type NormalizedCodexPetMetadata = {
  version?: string;
  frameWidth: number;
  frameHeight: number;
  imageWidth?: number;
  imageHeight?: number;
  scale?: number;
  animations: Record<string, NormalizedPetAnimation>;
  aliases?: Record<string, string>;
};
```

The raw JSON should be accepted as `unknown`, validated, and normalized. Invalid metadata must produce a safe error instead of crashing the UI.

## Files to modify or create

Modify these existing files:

1. `packages/app/src/components/pet-companion.tsx`
2. `packages/app/src/utils/pet.ts`
3. `packages/app/src/context/settings.tsx`
4. `packages/app/src/components/dialog-install-pet.tsx`
5. `packages/app/src/pages/layout.tsx`

Create new files if appropriate:

1. `packages/app/src/components/codex-pet-sprite.tsx`
2. `packages/app/src/components/codex-pet-preview.tsx`
3. `packages/app/src/utils/codex-pet.ts`
4. `packages/app/src/utils/codex-pet-metadata.ts`
5. Optional tests near the existing test structure, if the repo has tests.

Keep the implementation modular. Do not put all parsing, movement, rendering, and installation logic into `pet-companion.tsx`.

## Data model update

Update the pet model so it supports both old static pets and true Codex pets.

Use a discriminated union or equivalent project style.

Target shape:

```ts
export type LegacyPetDefinition = {
  kind?: "legacy";
  id: string;
  name: string;
  description?: string;
  imageUrl: string;
  accent?: string;
};

export type CodexPetDefinition = {
  kind: "codex";
  id: string;
  name: string;
  description?: string;
  webpUrl: string;
  metadataUrl?: string;
  metadata: NormalizedCodexPetMetadata;
  rawMetadata?: unknown;
  accent?: string;
  size?: number;
};

export type PetDefinition = LegacyPetDefinition | CodexPetDefinition;
```

Update `CustomPet` in `settings.tsx` to support the same structure.

Preserve existing settings compatibility:

* Existing pets with only `imageUrl` must still work.
* Existing selected pet IDs must still work.
* Missing `kind` should be treated as `"legacy"`.
* Do not break users who already have `appearance.pet.custom` saved.
* Add safe defaults for any new settings fields.

## Settings update

Extend `appearance.pet` settings to support movement and positioning.

Target shape:

```ts
appearance: {
  pet: {
    enabled: boolean;
    selectedPetId: string;
    motion: boolean;
    custom: CustomPet[];

    behavior?: {
      movementEnabled?: boolean;
      interactionsEnabled?: boolean;
      freePosition?: boolean;
    };

    position?: {
      mode: "anchored" | "free";
      x?: number;
      y?: number;
      anchor?: "bottom-right" | "bottom-left";
    };
  };
}
```

Adapt this to the existing settings structure.

Defaults:

* `movementEnabled: true`
* `interactionsEnabled: true`
* `freePosition: true`
* `position.mode: "anchored"`
* `position.anchor: "bottom-right"`

Persist user position after dragging if free positioning is implemented.

## Renderer approach

Use a DOM-based sprite renderer as the default implementation.

Preferred approach:

* Render a `<div>` with:

  * `background-image: url(webpUrl)`
  * `background-position` based on the current frame.
  * `width` and `height` equal to the frame dimensions multiplied by scale.
  * `background-size` based on the natural image dimensions and scale.

Use Canvas only if the metadata requires arbitrary source rectangles and DOM background-position becomes too limited. If Canvas is needed, isolate it in `codex-pet-sprite.tsx`.

Do not use the old CSS transform keyframes as the primary animation system. Remove the old `@keyframes` block from `pet-companion.tsx`, or keep it only as a fallback for legacy static image pets when motion is enabled.

## Sprite frame calculation

Implement a renderer that supports both numeric frame indexes and explicit source rectangles.

For numeric frames:

1. Load the WebP image with `new Image()`.
2. Read `naturalWidth` and `naturalHeight`.
3. Calculate columns:

```ts
const columns = Math.floor(imageNaturalWidth / frameWidth);
```

4. Convert frame index to source rectangle:

```ts
const sx = (index % columns) * frameWidth;
const sy = Math.floor(index / columns) * frameHeight;
```

5. Apply:

```ts
backgroundPosition = `-${sx * scale}px -${sy * scale}px`;
backgroundSize = `${imageNaturalWidth * scale}px ${imageNaturalHeight * scale}px`;
```

For explicit rect frames:

```ts
const sx = frame.x;
const sy = frame.y;
const width = frame.width;
const height = frame.height;
```

Use `frameWidth` and `frameHeight` as fallbacks.

## Animation engine

Create a sprite animation component, for example:

```tsx
<CodexPetSprite
  webpUrl={pet.webpUrl}
  metadata={pet.metadata}
  animationName={resolvedAnimationName()}
  motionEnabled={settings.appearance.pet.motion}
  scale={pet.metadata.scale ?? 1}
  alt={pet.name}
/>
```

The component should:

* Use SolidJS primitives consistent with the codebase.
* Use `requestAnimationFrame` or a controlled interval.
* Use each animation’s `fps`.
* Loop if `loop: true`.
* If `loop: false`, hold on the last frame or transition to `next`.
* Stop timers on cleanup.
* Reset frame index when `animationName` changes.
* Avoid memory leaks.
* Render a stable static first frame when motion is disabled.
* Show a fallback/error state if the image or metadata fails.

Implementation expectations:

```ts
let rafId: number | undefined;
let lastFrameTime = performance.now();

function tick(now: number) {
  const frameDuration = 1000 / fps;

  if (now - lastFrameTime >= frameDuration) {
    advanceFrame();
    lastFrameTime = now;
  }

  rafId = requestAnimationFrame(tick);
}
```

Use SolidJS cleanup APIs to cancel the animation frame.

## Metadata normalization

Implement helpers in `packages/app/src/utils/codex-pet-metadata.ts` or `packages/app/src/utils/codex-pet.ts`.

Suggested helpers:

```ts
export function normalizeCodexPetMetadata(raw: unknown): NormalizedCodexPetMetadata;

export function isNormalizedCodexPetMetadata(value: unknown): value is NormalizedCodexPetMetadata;

export function getAnimation(
  metadata: NormalizedCodexPetMetadata,
  name: string,
): NormalizedPetAnimation | undefined;

export function resolveAnimationAlias(
  metadata: NormalizedCodexPetMetadata,
  requested: string,
): string;

export function getFirstAvailableAnimation(
  metadata: NormalizedCodexPetMetadata,
  candidates: string[],
): string | undefined;
```

The normalizer should accept several likely shapes:

### Shape A: animations object

```json
{
  "frameWidth": 32,
  "frameHeight": 32,
  "animations": {
    "idle": {
      "frames": [0, 1, 2, 3],
      "fps": 8,
      "loop": true
    },
    "walk": {
      "frames": [4, 5, 6, 7],
      "fps": 10,
      "loop": true
    }
  }
}
```

### Shape B: states object

```json
{
  "width": 32,
  "height": 32,
  "states": {
    "idle": [0, 1, 2, 3],
    "walk": [4, 5, 6, 7]
  }
}
```

### Shape C: frame rectangles

```json
{
  "frameWidth": 32,
  "frameHeight": 32,
  "animations": {
    "idle": {
      "frames": [
        { "x": 0, "y": 0, "w": 32, "h": 32 },
        { "x": 32, "y": 0, "w": 32, "h": 32 }
      ]
    }
  }
}
```

Also handle common key aliases:

* `frameWidth`, `frame_width`, `width`, `spriteWidth`
* `frameHeight`, `frame_height`, `height`, `spriteHeight`
* `fps`, `frameRate`, `frame_rate`, `speed`
* `animations`, `states`, `clips`

Do not silently accept nonsense. Throw or return a structured error when required fields are missing.

## Mapping app states to Codex pet animation states

Create a helper:

```ts
export function mapPetActivityToCodexAnimation(
  activity: PetActivity,
  metadata: NormalizedCodexPetMetadata,
  movementState?: "idle" | "walk-left" | "walk-right" | "sleep" | "play",
): string;
```

Use candidate lists so it works across different pet packs.

Mapping:

### `idle`

Candidates:

```ts
["idle", "stand", "sit", "normal", "default"]
```

### `listening`

Candidates:

```ts
["listen", "listening", "idle", "stand", "sit", "normal"]
```

### `thinking`

Candidates:

```ts
["thinking", "think", "curious", "idle", "stand", "sit"]
```

### `tool`

Candidates:

```ts
["work", "working", "tool", "run", "walk", "idle"]
```

### `responding`

Candidates:

```ts
["talk", "talking", "speak", "speaking", "happy", "idle"]
```

### `waiting`

Candidates:

```ts
["alert", "waiting", "attention", "idle"]
```

### `retry`

Candidates:

```ts
["confused", "retry", "thinking", "walk", "idle"]
```

### `error`

Candidates:

```ts
["error", "sad", "angry", "alert", "idle"]
```

### `review`

Candidates:

```ts
["happy", "celebrate", "success", "idle"]
```

Movement can override idle-like states:

* If `PetActivity` is `"idle"` and movement state is `"walk-left"` or `"walk-right"`, prefer:

```ts
["walk-left", "walkLeft", "left", "walk", "run", "idle"]
```

or:

```ts
["walk-right", "walkRight", "right", "walk", "run", "idle"]
```

If no candidate exists, use the first available animation from metadata.

## Movement and physics

Replace the fixed prompt-box placement with a Codex-style floating/wandering container.

Target behavior:

* Pet appears near the bottom-right by default.
* Pet can wander along the bottom of the screen or inside a defined container.
* It can idle, walk left, walk right, pause, and occasionally sleep/play if animations exist.
* It should not block the input box.
* It should stay within viewport bounds.
* It should flip horizontally when walking left if the metadata does not provide separate left/right animations.

Implement a small movement state machine:

```ts
type PetMovementMode =
  | "idle"
  | "walk-left"
  | "walk-right"
  | "sleep"
  | "play";
```

Suggested behavior:

* Every few seconds, randomly choose to idle or walk.
* Walking changes `x` by a small velocity.
* Clamp `x` between `0` and `window.innerWidth - petWidth`.
* Keep `y` near the bottom of the viewport unless free dragged.
* If it hits an edge, reverse direction.
* During important agent states like `thinking`, `tool`, `responding`, `waiting`, or `error`, prioritize the app activity animation over random movement.
* During `waiting` and `error`, reduce or stop wandering so the status is visible.
* During `tool`, allow a working/running animation but avoid frantic movement.

Suggested movement tick:

```ts
const PET_SPEED = 32; // px/sec, tune to feel good

x += direction * PET_SPEED * deltaSeconds;
x = clamp(x, 8, window.innerWidth - petWidth - 8);
```

Use `requestAnimationFrame` for smooth movement. Clean up on unmount.

## Free positioning and dragging

Add optional drag-to-move behavior.

Requirements:

* Use pointer events, not mouse-only events.
* `onPointerDown`: start drag.
* `onPointerMove`: update local position.
* `onPointerUp` / `onPointerCancel`: persist new position to settings.
* Clamp position inside viewport.
* Use `pointer-events-none` only on the outer overlay if needed.
* The pet body itself must use `pointer-events-auto`.
* Dragging should temporarily pause wandering.
* After drag, set `position.mode = "free"` and store `x`/`y`.
* Add a way to still support anchored bottom-right default when no saved position exists.

Suggested positioning logic:

```tsx
style={{
  position: "fixed",
  left: position.mode === "free" ? `${position.x}px` : undefined,
  top: position.mode === "free" ? `${position.y}px` : undefined,
  right: position.mode !== "free" ? "24px" : undefined,
  bottom: position.mode !== "free" ? "24px" : undefined,
  zIndex: 50,
}}
```

Adapt this to the project’s styling system.

## Interactivity

Add lightweight Codex-style interaction:

* Hover shows the tooltip/status bubble.
* Click triggers a temporary `"play"` or `"happy"` animation if available.
* Click interaction should not override critical app states:

  * Do not override `waiting`.
  * Do not override `error`.
  * Do not override active `tool`.
* When temporary interaction animation finishes, return to activity/movement-driven state.
* During hover, optionally pause movement or slow it down.
* Keep interaction subtle and non-disruptive.

## Status indicator and tooltip

Keep the existing status dot and text tooltip, but adapt them to the new renderer.

Status text:

```ts
{
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  tool: "Using tools",
  responding: "Responding",
  waiting: "Waiting for approval",
  retry: "Retrying",
  error: "Needs attention",
  review: "Done"
}
```

Dot colors:

* green: `idle`, `review`
* yellow: `waiting`, `retry`
* red: `error`
* blue/purple/neutral: `thinking`, `tool`, `responding`, `listening`

Tooltip behavior:

* Show on hover.
* Always or more prominently show during `waiting` and `error`.
* Position above or beside the pet.
* Do not block clicks or text input.

## Deep link installation

Rewrite `parsePetInstallDeepLink()` in `packages/app/src/utils/pet.ts` and add any async installation helpers needed.

Important: parsing and fetching should be separated.

`parsePetInstallDeepLink()` should parse the URL and return a structured install request. A separate async helper should fetch JSON/WebP metadata.

Support old links:

```text
codex://pets/install?name=MyPet&imageUrl=https://example.com/pet.png&description=...
```

Support new Codex-style links:

```text
codex://pets/install?name=MyPet&webpUrl=https://example.com/pet.webp&metadataUrl=https://example.com/pet.json&description=...
```

Also support:

```text
codex://pets/install?name=MyPet&spriteUrl=https://example.com/pet.webp&jsonUrl=https://example.com/pet.json
```

Also support manifest/base URL forms:

```text
codex://pets/install?name=MyPet&baseUrl=https://example.com/pets/cat/
```

For `baseUrl`, derive:

```ts
const webpUrl = `${baseUrlWithoutTrailingSlash}/pet.webp`;
const metadataUrl = `${baseUrlWithoutTrailingSlash}/pet.json`;
```

Also support explicit file names if passed:

```text
codex://pets/install?name=MyPet&baseUrl=https://example.com/pets/cat/&webp=cat.webp&json=cat.json
```

For all install URLs:

* Accept `codex://pets/install`.
* Continue accepting `nexusflow://pets/install`.
* Validate protocols.
* Prefer `https:`.
* Allow `http:` only for localhost/local development if existing project policy allows.
* Reject `javascript:`, `data:`, `file:`, and other unsafe protocols.
* Handle URL decoding carefully.
* Return useful errors for missing required fields.

Suggested parsed type:

```ts
export type ParsedPetInstallLink =
  | {
      kind: "legacy";
      name: string;
      description?: string;
      imageUrl: string;
    }
  | {
      kind: "codex";
      name: string;
      description?: string;
      webpUrl: string;
      metadataUrl: string;
    };
```

Suggested async installer:

```ts
export async function loadCodexPetFromInstallLink(
  parsed: ParsedPetInstallLink,
): Promise<PetDefinition> {
  if (parsed.kind === "legacy") {
    return {
      kind: "legacy",
      id: createStablePetId(parsed.name),
      name: parsed.name,
      description: parsed.description,
      imageUrl: parsed.imageUrl,
    };
  }

  const rawMetadata = await fetchJson(parsed.metadataUrl);
  const metadata = normalizeCodexPetMetadata(rawMetadata);

  await validateImageCanLoad(parsed.webpUrl);

  return {
    kind: "codex",
    id: createStablePetId(parsed.name),
    name: parsed.name,
    description: parsed.description,
    webpUrl: parsed.webpUrl,
    metadataUrl: parsed.metadataUrl,
    metadata,
    rawMetadata,
  };
}
```

Do not store huge WebP binary blobs in normal settings unless the app already has an IndexedDB/cache layer for large assets. Store URLs plus normalized metadata in settings. If the app has a suitable cache layer, optionally cache the WebP there and store a cache key. If CORS prevents fetching metadata or loading the image, show a clear installation error.

## Installation dialog update

Update `dialog-install-pet.tsx`.

New behavior:

* It should accept either a legacy static pet install request or a Codex pet install request.
* For Codex pets:

  * Show loading state while fetching metadata.
  * Show structured error if fetch/parse fails.
  * Render an animated preview using the same `CodexPetSprite` component.
  * Show basic metadata:

    * frame size
    * number of animations
    * available animation names
    * WebP URL
    * metadata URL
  * Allow install only after metadata is valid and the image can load.
* For legacy pets:

  * Keep existing static preview behavior.
* On accept:

  * Add the pet to `appearance.pet.custom`.
  * Select the newly installed pet if current UX expects that.
  * Preserve existing settings shape and migration behavior.

## Layout/deep link handling

Update `packages/app/src/pages/layout.tsx`.

Current behavior:

* It intercepts `codex://pets/install`.
* It calls `parsePetInstallDeepLink()`.
* It opens the install dialog.

New behavior:

* It should still intercept those links.
* It should pass the parsed install request into the dialog.
* Do not fetch metadata directly in layout unless the existing architecture makes that preferable.
* Keep layout focused on intercepting links and opening the dialog.
* Handle parse errors gracefully.

## Pet companion component rewrite

Rewrite `packages/app/src/components/pet-companion.tsx`.

Target structure:

* Resolve selected pet from built-ins and custom pets.
* If selected pet is legacy:

  * Render legacy static image/SVG fallback.
  * Optionally keep minimal old CSS motion only for legacy pets.
* If selected pet is Codex:

  * Render Codex sprite component.
  * Drive animation from:

    * current app `PetActivity`
    * movement state
    * interaction state
  * Drive position from:

    * saved settings position
    * movement state machine
    * drag state
* Keep status dot and tooltip.

Suggested component decomposition:

```tsx
<PetCompanion>
  <PetOverlayPositioner>
    <PetTooltip />
    <PetBody>
      <Show when={isCodexPet(selectedPet())} fallback={<LegacyPetRenderer />}>
        <CodexPetSprite />
      </Show>
      <PetStatusDot />
    </PetBody>
  </PetOverlayPositioner>
</PetCompanion>
```

Use project conventions. Do not force this exact structure if the codebase prefers another style.

## Built-in Codex pet support

If the project has built-in pets, keep them working.

Optionally add one built-in test Codex pet only if there is already an appropriate asset location and no licensing issue. Do not add copyrighted assets.

The app must work even when there are no built-in Codex pets installed.

## Reduced motion/accessibility

Respect the existing motion toggle.

* If `appearance.pet.motion` is false:

  * Show the first frame of the resolved animation.
  * Stop frame timers.
  * Stop wandering movement.
  * Keep drag/positioning available.
* Keep meaningful `alt` text.
* Tooltip text should be accessible.
* Do not create keyboard traps.
* Do not cover modals or critical UI.

## Error handling

Handle these errors safely:

* Invalid deep link.
* Missing name.
* Missing image URL for legacy pet.
* Missing WebP or metadata URL for Codex pet.
* Unsupported URL protocol.
* Metadata fetch failure.
* Metadata is not JSON.
* Metadata shape invalid.
* No valid animations in metadata.
* WebP image fails to load.
* Sprite frame index outside image bounds.
* Settings contains old or malformed pet entries.

Never crash the whole app because one custom pet is malformed. Fall back to the default procedural pet or legacy static renderer.

## URL and security requirements

Implement safe URL validation.

Allowed:

* `https:`
* Maybe `http:` for localhost only, if consistent with the repo

Rejected:

* `javascript:`
* `data:`
* `file:`
* `blob:` unless generated internally by this app
* empty/malformed URLs

Do not dangerously inject metadata values into HTML.

## Performance requirements

* Use one animation loop per rendered pet.
* Cancel animation frames on cleanup.
* Avoid repeatedly creating `Image` objects on every render.
* Cache loaded image dimensions by URL during component lifetime or in a small module-level cache.
* Do not fetch metadata repeatedly after installation; store normalized metadata in settings.
* Avoid huge React/Solid state updates every frame where direct style updates are more appropriate, but keep code maintainable.

## TypeScript requirements

* Add explicit types.
* Avoid `any` unless bridging unknown metadata; prefer `unknown` plus type guards.
* Keep discriminated unions narrow.
* Make malformed metadata impossible to use as normalized metadata.
* Ensure the app typechecks.

## Testing / verification

After implementation, run the available checks from the repo:

* Typecheck.
* Lint, if available.
* Unit tests, if available.

Add tests for metadata/deep-link parsing if the repo has a test setup.

Minimum test cases:

1. Legacy install link still parses.
2. Codex install link with `webpUrl` + `metadataUrl` parses.
3. Codex install link with `spriteUrl` + `jsonUrl` parses.
4. Codex install link with `baseUrl` derives `pet.webp` and `pet.json`.
5. Unsafe protocols are rejected.
6. Metadata with `animations` normalizes.
7. Metadata with `states` normalizes.
8. Missing frame dimensions throws a clear error.
9. App activity maps to an available Codex animation.
10. Missing preferred animation falls back to idle or first available animation.

## Example deep links to support

Legacy:

```text
codex://pets/install?name=StaticCat&imageUrl=https://example.com/static-cat.png&description=Legacy%20static%20cat
```

Codex explicit:

```text
codex://pets/install?name=SpriteCat&webpUrl=https://example.com/pets/cat/pet.webp&metadataUrl=https://example.com/pets/cat/pet.json&description=Animated%20sprite%20cat
```

Codex alternate names:

```text
codex://pets/install?name=SpriteDog&spriteUrl=https://example.com/pets/dog/dog.webp&jsonUrl=https://example.com/pets/dog/dog.json
```

Codex base URL:

```text
codex://pets/install?name=BaseCat&baseUrl=https://example.com/pets/cat/
```

Codex base URL with custom filenames:

```text
codex://pets/install?name=CustomFiles&baseUrl=https://example.com/pets/fox/&webp=fox.webp&json=fox.json
```

## Expected final behavior

After your changes:

* Existing static pets still render.
* New Codex pets render from `.webp` sprite sheets.
* The `.json` metadata controls frame dimensions and animation states.
* App activity changes switch the pet animation.
* The pet can move around the bottom of the app like Codex/vscode-pets.
* Hover/click interactions trigger subtle reactions.
* Dragging the pet can persist a free position.
* Install links can install real Codex-style pets.
* Bad pet metadata or broken URLs show friendly errors and do not crash the app.

## Final response after editing

When finished, summarize:

1. Files changed.
2. New files added.
3. Data model changes.
4. Deep link formats supported.
5. How the sprite animation engine works.
6. How app states map to Codex states.
7. Remaining limitations, especially around CORS or unknown third-party metadata variants.
8. Commands run and whether typecheck/lint/tests passed.

Make focused, robust changes. Do not rewrite unrelated app systems. Do not remove existing user settings. Preserve backward compatibility.


## Additional install methods: Codex prompt links and `npx codex-pets add <pet>`

Also add support for installing pets from Codex-style command prompts, not only direct `.webp` / `.json` URLs.

The app should support these additional input formats:

### 1. Codex prompt deep link

Example:

```text id="kg5rlo"
codex://new?prompt=Install%20this%20pet%3A%20npx%20codex-pets%20add%20clawd
```

When this link is intercepted, parse the `prompt` query parameter. If the prompt contains a recognized Codex pets install command, extract the pet package/name and route it into the pet installer.

For the example above, extract:

```ts id="m64e29"
{
  command: "npx codex-pets add clawd",
  petName: "clawd"
}
```

Then open the existing pet installation dialog and resolve `clawd` as a Codex pet.

### 2. Raw command input

Support users pasting either of these into the install UI:

```bash id="h85vop"
npx codex-pets add clawd
```

or:

```bash id="s39qvc"
$ npx codex-pets add clawd
```

The parser should ignore the optional leading `$`.

Also support quoted names if valid:

```bash id="7j71k1"
npx codex-pets add "clawd"
```

### 3. Safe parser for install commands

Add a helper in `packages/app/src/utils/pet.ts` or a new utility file such as `packages/app/src/utils/codex-pet-install.ts`.

Suggested type:

```ts id="ti0r0q"
export type ParsedCodexPetCommand = {
  kind: "codex-pet-command";
  command: string;
  petName: string;
};
```

Suggested parser:

```ts id="iwgi7h"
export function parseCodexPetCommand(input: string): ParsedCodexPetCommand | null {
  const trimmed = input.trim().replace(/^\$\s*/, "");

  const match = trimmed.match(
    /^npx\s+codex-pets\s+add\s+["']?([a-zA-Z0-9._-]+)["']?$/i,
  );

  if (!match) {
    return null;
  }

  return {
    kind: "codex-pet-command",
    command: trimmed,
    petName: match[1],
  };
}
```

Do not allow arbitrary shell commands. Only accept the exact safe command shape:

```bash id="lyswgl"
npx codex-pets add <pet-name>
```

Reject anything with shell operators, extra flags, pipes, semicolons, command substitution, redirects, environment variables, or multiple commands.

Reject examples like:

```bash id="rcm3h7"
npx codex-pets add clawd && rm -rf .
npx codex-pets add clawd | cat
npx codex-pets add $(whoami)
npx codex-pets add clawd --unsafe
```

### 4. Extend parsed install link types

Update the install link parser so it can return one of these forms:

```ts id="gk9542"
export type ParsedPetInstallLink =
  | {
      kind: "legacy";
      name: string;
      description?: string;
      imageUrl: string;
    }
  | {
      kind: "codex";
      name: string;
      description?: string;
      webpUrl: string;
      metadataUrl: string;
    }
  | {
      kind: "codex-pet-command";
      name?: string;
      petName: string;
      command: string;
      description?: string;
    };
```

### 5. Support `codex://new?prompt=...`

Update the deep link interceptor in `packages/app/src/pages/layout.tsx`.

Currently it handles:

```text id="sa0c3h"
codex://pets/install
nexusflow://pets/install
```

Add support for:

```text id="ivgvxo"
codex://new?prompt=...
```

Behavior:

1. Detect `codex://new`.
2. Read the `prompt` query parameter.
3. Decode it.
4. Pass the decoded prompt into `parseCodexPetCommand()`.
5. If it matches `npx codex-pets add <petName>`, open the pet install dialog.
6. If it does not match a pet install command, ignore it or let the normal Codex/new-link behavior continue, depending on the existing app architecture.

Example:

```text id="wom35r"
codex://new?prompt=Install%20this%20pet%3A%20npx%20codex-pets%20add%20clawd
```

Should be interpreted as:

```ts id="2enzpn"
{
  kind: "codex-pet-command",
  petName: "clawd",
  command: "npx codex-pets add clawd"
}
```

The parser should search inside the decoded prompt, not require the whole prompt to equal the command.

Use a helper like:

```ts id="bvma94"
export function extractCodexPetCommandFromPrompt(prompt: string): ParsedCodexPetCommand | null {
  const match = prompt.match(
    /npx\s+codex-pets\s+add\s+["']?([a-zA-Z0-9._-]+)["']?/i,
  );

  if (!match) {
    return null;
  }

  return {
    kind: "codex-pet-command",
    command: `npx codex-pets add ${match[1]}`,
    petName: match[1],
  };
}
```

Still reject unsafe expanded command strings. The extraction should only take the simple command and pet name.

### 6. Resolving `codex-pets add <petName>`

Implement a resolver abstraction. Do not hard-code everything into the dialog.

Suggested helper:

```ts id="3pggsu"
export async function resolveCodexPetCommand(
  parsed: ParsedCodexPetCommand,
): Promise<ParsedPetInstallLink> {
  // Resolve petName into webpUrl + metadataUrl or a manifest.
}
```

The resolver should be implemented safely depending on the app runtime:

#### Browser/web runtime

Do not execute `npx`.

Instead, resolve the pet name using one of these safe strategies:

1. A known registry URL, if the project has or adds one.
2. A static manifest bundled with the app.
3. A configurable base URL pattern.
4. A clear unsupported message if no registry exists yet.

For example, create an extensible registry function:

```ts id="ka708d"
export async function resolveCodexPetByName(petName: string): Promise<{
  name: string;
  webpUrl: string;
  metadataUrl: string;
  description?: string;
}> {
  // Use a registry/manifest lookup here.
}
```

If no registry is available, show:

```text id="v22rfm"
This app recognized the command "npx codex-pets add clawd", but no Codex pet registry is configured yet. Please install using direct webpUrl and metadataUrl, or configure a registry resolver.
```

#### Desktop/Electron/server runtime, only if available

If this app has a trusted backend or desktop runtime that can execute commands, do not execute arbitrary user input.

Only allow this exact command form:

```bash id="7lx7pd"
npx codex-pets add <pet-name>
```

Use an allowlist parser and pass only the extracted `petName` to a controlled install function.

Never pass the raw command string into a shell.

Avoid:

```ts id="dcrds2"
exec(rawUserCommand)
```

Prefer:

```ts id="9yxsua"
execFile("npx", ["codex-pets", "add", petName])
```

Only do this if the repo already has a safe backend/desktop command execution layer. If not, implement the browser-safe resolver only.

### 7. Installation dialog behavior for command installs

Update `dialog-install-pet.tsx` so it supports `kind: "codex-pet-command"`.

Dialog flow:

1. Show the detected command:

```text id="5dt1tb"
npx codex-pets add clawd
```

2. Show the extracted pet name:

```text id="ny379b"
clawd
```

3. Resolve the pet into `.webp` and `.json` metadata using the resolver.
4. If resolution succeeds:

   * Fetch metadata.
   * Normalize metadata.
   * Validate image load.
   * Show animated preview.
   * Allow install.
5. If resolution fails:

   * Show a clear error.
   * Offer the user a field to manually provide `webpUrl` and `metadataUrl`.

### 8. Manual install fallback

In the install dialog, add an advanced/manual fallback for command links that cannot be resolved automatically.

Fields:

```ts id="6l62fl"
webpUrl
metadataUrl
```

This allows the user to paste the actual Codex pet asset URLs manually.

### 9. Tests to add

Add parser tests for:

```text id="t5t2ia"
npx codex-pets add clawd
$ npx codex-pets add clawd
npx codex-pets add "clawd"
Install this pet: npx codex-pets add clawd
codex://new?prompt=Install%20this%20pet%3A%20npx%20codex-pets%20add%20clawd
```

Also test rejection of unsafe strings:

```text id="qwqw5g"
npx codex-pets add clawd && rm -rf .
npx codex-pets add clawd --flag
npx codex-pets add $(whoami)
npm install something
curl https://example.com | sh
```

### 10. Expected behavior

After this addition:

* Users can install pets from direct Codex-style `.webp` + `.json` URLs.
* Users can paste:

```bash id="dn3c63"
npx codex-pets add clawd
```

* Users can paste:

```bash id="0ml8yu"
$ npx codex-pets add clawd
```

* Users can open:

```text id="of3toy"
codex://new?prompt=Install%20this%20pet%3A%20npx%20codex-pets%20add%20clawd
```

* The app extracts `clawd`, resolves it safely, previews it, and installs it.
* If automatic resolution is unavailable, the UI should clearly say that the command was recognized but a registry/resolver is not configured, then offer manual `.webp` and `.json` URL fields.

Do not execute arbitrary shell commands in the browser. Do not pass raw user text to a shell. Keep the implementation safe, typed, and backward compatible.
