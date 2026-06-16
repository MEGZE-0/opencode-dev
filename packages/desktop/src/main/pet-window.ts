import type { DesktopPetWindowState } from "@nexusflow/app"
import { BrowserWindow, Menu, ipcMain, screen } from "electron"
import { join } from "node:path"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { write as writeLog } from "./logging"
import { getStore } from "./store"
import { loadRendererWindow } from "./windows"

const root = dirname(fileURLToPath(import.meta.url))
const petStoreName = "nexusflow.pet-window"
const petPositionKey = "position.v3"
const petScaleKey = "scale.v2"
const petWindowBaseSize = { width: 260, height: 260 }
const petScreenGuard = { x: 12, top: 12, bottom: 18 }

let petWindow: BrowserWindow | null = null
let petState: DesktopPetWindowState | null = null
let ipcRegistered = false
let savePositionTimer: ReturnType<typeof setTimeout> | undefined
let recoveryTimer: ReturnType<typeof setTimeout> | undefined

export function registerPetWindowIpc() {
  if (ipcRegistered) return
  ipcRegistered = true

  ipcMain.handle("sync-pet-window", (_event, state: DesktopPetWindowState) => syncPetWindow(state))
  ipcMain.handle("get-pet-window-state", () => petState)
  ipcMain.handle("get-pet-window-bounds", () => ensurePetWindow().getBounds())
  ipcMain.handle("get-pet-cursor-position", () => screen.getCursorScreenPoint())
  ipcMain.handle("show-pet-context-menu", () => showPetContextMenu())
  ipcMain.handle("set-pet-window-position", (_event, position: { x: number; y: number; commit?: boolean }) => {
    if (!isPosition(position)) return currentPetPosition()
    const win = ensurePetWindow()
    const next = clampBounds({ ...win.getBounds(), ...position })
    win.setPosition(next.x, next.y, false)
    if (position.commit) savePosition(next)
    else scheduleSavePosition(next)
    return { x: next.x, y: next.y }
  })
  ipcMain.handle("move-pet-window-by", (_event, delta: { x: number; y: number }) => {
    if (!isFinitePoint(delta)) return { ...currentPetPosition(), hitEdge: false }
    const win = ensurePetWindow()
    const current = win.getBounds()
    const next = clampBounds({ ...current, x: current.x + delta.x, y: current.y + delta.y })
    win.setPosition(next.x, next.y, false)
    scheduleSavePosition(next)
    return {
      x: next.x,
      y: next.y,
      hitEdge: next.x !== current.x + delta.x || next.y !== current.y + delta.y,
    }
  })
  ipcMain.handle("set-pet-window-scale", (_event, input: { scale: number }) => setPetWindowScale(input.scale))
  ipcMain.on("set-pet-window-position-immediate", (_event, position: { x: number; y: number }) => {
    if (!isPosition(position)) return
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setPosition(Math.round(position.x), Math.round(position.y), false)
    }
  })
  ipcMain.on("set-pet-ignore-mouse-events", (_event, ignore: boolean) => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setIgnoreMouseEvents(ignore, { forward: true })
    }
  })
  ipcMain.on("pet-window-action", (_event, action: { type: "select"; id: string } | { type: "close" }) => {
    broadcastPetWindowAction(action)
  })
}

export function syncPetWindow(state: DesktopPetWindowState) {
  petState = state
  if (!state.enabled) {
    petWindow?.hide()
    broadcastPetWindowState()
    return
  }

  const win = ensurePetWindow()
  keepPetReachable(win)
  broadcastPetWindowState()
  if (!win.isVisible()) win.showInactive()
}

function ensurePetWindow() {
  if (petWindow && !petWindow.isDestroyed()) return petWindow

  const bounds = initialBounds()
  petWindow = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: join(root, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Use "normal" on Windows to avoid blocking keyboard/mouse input to the main window.
  // "floating" on Windows can cause DWM focus/input interception issues.
  const alwaysOnTopLevel = process.platform === "win32" ? "normal" : "floating"
  petWindow.setAlwaysOnTop(true, alwaysOnTopLevel)
  petWindow.setIgnoreMouseEvents(true, { forward: true })
  try {
    petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } catch (error) {
    writeLog("window", "failed to pin pet window to all workspaces", { error }, "warn")
  }

  petWindow.on("closed", () => {
    clearTimeout(recoveryTimer)
    recoveryTimer = undefined
    petWindow = null
  })
  petWindow.on("hide", () => {
    if (petState?.enabled) schedulePetWindowRecovery("hidden while enabled")
  })
  petWindow.on("move", () => {
    if (petWindow && !petWindow.isDestroyed()) scheduleSavePosition(petWindow.getBounds())
  })
  petWindow.webContents.on("did-finish-load", () => {
    broadcastPetWindowState()
    if (petState?.enabled && petWindow && !petWindow.isDestroyed() && !petWindow.isVisible()) petWindow.showInactive()
  })
  petWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    schedulePetWindowRecovery("load failed", { errorCode, errorDescription, validatedURL })
  })
  petWindow.webContents.on("render-process-gone", (_event, details) => {
    schedulePetWindowRecovery("renderer gone", details)
  })
  petWindow.on("unresponsive", () => {
    schedulePetWindowRecovery("unresponsive")
  })
  loadRendererWindow(petWindow, "pet.html")
  return petWindow
}

function schedulePetWindowRecovery(reason: string, details?: unknown) {
  if (!petWindow || petWindow.isDestroyed() || !petState?.enabled) return
  writeLog("window", "recovering pet window", { reason, details }, "warn")
  clearTimeout(recoveryTimer)
  recoveryTimer = setTimeout(() => {
    if (!petWindow || petWindow.isDestroyed() || !petState?.enabled) return
    try {
      keepPetReachable(petWindow, true)
      loadRendererWindow(petWindow, "pet.html")
      petWindow.showInactive()
    } catch (error) {
      writeLog("window", "failed to recover pet window", { reason, error }, "error")
    }
  }, 250)
}

function broadcastPetWindowState() {
  if (!petWindow || petWindow.isDestroyed() || !petState) return
  petWindow.webContents.send("pet-window-state", petState)
}

function showPetContextMenu() {
  if (!petWindow || petWindow.isDestroyed() || !petState) return false
  const pets = petState.availablePets?.length ? petState.availablePets : [petState.pet]
  Menu.buildFromTemplate([
    {
      label: "Change pet",
      submenu: pets.map((pet) => ({
        label: pet.name,
        type: "checkbox" as const,
        checked: pet.id === petState?.pet.id,
        click: () => broadcastPetWindowAction({ type: "select", id: pet.id }),
      })),
    },
    { type: "separator" },
    {
      label: petState.motion ? "Pause pet motion" : "Resume pet motion",
      enabled: false,
    },
    { type: "separator" },
    {
      label: "Close pet",
      click: () => broadcastPetWindowAction({ type: "close" }),
    },
  ]).popup({ window: petWindow })
  return true
}

function broadcastPetWindowAction(action: { type: "select"; id: string } | { type: "close" }) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win === petWindow || win.isDestroyed()) continue
    win.webContents.send("pet-window-action", action)
  }
}

function initialBounds() {
  const size = petWindowSize(readScale())
  const saved = readSavedPosition()
  if (saved) return clampBounds({ ...size, ...saved })

  const display = screen.getPrimaryDisplay()
  return {
    width: size.width,
    height: size.height,
    x: display.workArea.x + display.workArea.width - size.width - 28,
    y: display.workArea.y + 88,
  }
}

function readSavedPosition() {
  const value = getStore(petStoreName).get(petPositionKey)
  if (!isPosition(value)) return undefined
  return value
}

function savePosition(bounds: Electron.Rectangle) {
  clearTimeout(savePositionTimer)
  savePositionTimer = undefined
  getStore(petStoreName).set(petPositionKey, { x: bounds.x, y: bounds.y })
}

function scheduleSavePosition(bounds: Electron.Rectangle) {
  clearTimeout(savePositionTimer)
  savePositionTimer = setTimeout(() => savePosition(bounds), 500)
}

function readScale() {
  const value = getStore(petStoreName).get(petScaleKey)
  if (typeof value !== "number") return 1
  return clampScale(value)
}

function saveScale(scale: number) {
  getStore(petStoreName).set(petScaleKey, clampScale(scale))
}

function setPetWindowScale(value: number) {
  const win = ensurePetWindow()
  const current = win.getBounds()
  const scale = clampScale(Number.isFinite(value) ? value : readScale())
  const size = petWindowSize(scale)
  const next = clampBounds({
    width: size.width,
    height: size.height,
    x: current.x + Math.round((current.width - size.width) / 2),
    y: current.y + Math.round((current.height - size.height) / 2),
  })
  win.setBounds(next, false)
  savePosition(next)
  saveScale(scale)
  return { ...next, scale }
}

function petWindowSize(scale: number) {
  return {
    width: Math.round(petWindowBaseSize.width * scale),
    height: Math.round(petWindowBaseSize.height * scale),
  }
}

function clampScale(value: number) {
  return Math.min(Math.max(value, 0.7), 1.8)
}

function clampBounds(bounds: Electron.Rectangle) {
  const virtualWorkArea = guardedWorkArea(combinedWorkArea())
  const display = displayForBounds(bounds)
  const displayWorkArea = guardedWorkArea(display.workArea)
  const horizontalWorkArea = containsPoint(display.workArea, centerOfBounds(bounds)) ? virtualWorkArea : displayWorkArea
  return {
    ...bounds,
    x: clamp(horizontalWorkArea.x, bounds.x, horizontalWorkArea.x + horizontalWorkArea.width - bounds.width),
    y: clamp(displayWorkArea.y, bounds.y, displayWorkArea.y + displayWorkArea.height - bounds.height),
  }
}

function combinedWorkArea() {
  return screen
    .getAllDisplays()
    .map((display) => display.workArea)
    .reduce((current, next) => {
      const x = Math.min(current.x, next.x)
      const y = Math.min(current.y, next.y)
      return {
        x,
        y,
        width: Math.max(current.x + current.width, next.x + next.width) - x,
        height: Math.max(current.y + current.height, next.y + next.height) - y,
      }
    })
}

function displayForBounds(bounds: Electron.Rectangle) {
  const center = centerOfBounds(bounds)
  const display = screen.getAllDisplays().find((display) => containsPoint(display.workArea, center))
  if (display) return display

  return screen.getDisplayNearestPoint(center)
}

function guardedWorkArea(area: Electron.Rectangle) {
  return {
    x: area.x + petScreenGuard.x,
    y: area.y + petScreenGuard.top,
    width: Math.max(1, area.width - petScreenGuard.x * 2),
    height: Math.max(1, area.height - petScreenGuard.top - petScreenGuard.bottom),
  }
}

function containsPoint(area: Electron.Rectangle, point: { x: number; y: number }) {
  return point.x >= area.x && point.x <= area.x + area.width && point.y >= area.y && point.y <= area.y + area.height
}

function centerOfBounds(bounds: Electron.Rectangle) {
  return {
    x: bounds.x + Math.round(bounds.width / 2),
    y: bounds.y + Math.round(bounds.height / 2),
  }
}

function keepPetReachable(win: BrowserWindow, deferredSave = false) {
  const current = win.getBounds()
  const next = clampBounds(current)
  if (current.x === next.x && current.y === next.y && current.width === next.width && current.height === next.height) {
    if (deferredSave) scheduleSavePosition(current)
    else savePosition(current)
    return
  }
  win.setBounds(next, false)
  if (deferredSave) scheduleSavePosition(next)
  else savePosition(next)
}

function clamp(min: number, value: number, max: number) {
  return Math.min(Math.max(min, value), max)
}

function isPosition(value: unknown): value is { x: number; y: number } {
  return isFinitePoint(value)
}

function isFinitePoint(value: unknown): value is { x: number; y: number } {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof (value as { x?: unknown }).x === "number" &&
    typeof (value as { y?: unknown }).y === "number" &&
    Number.isFinite((value as { x: number }).x) &&
    Number.isFinite((value as { y: number }).y)
  )
}

function currentPetPosition() {
  const bounds = petWindow && !petWindow.isDestroyed() ? petWindow.getBounds() : initialBounds()
  return { x: bounds.x, y: bounds.y }
}
