import {onCleanup} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {clamp} from 'es-toolkit'
import type {LayerStack} from '@internal/frontend-app-api/lib/layers'
import {morph} from '../../lib/morph.js'
import type {LauncherDrag} from './drag.js'
import {viewportHeight, viewportWidth} from './layout.js'
import {
  DRAG_THRESHOLD,
  MIN_SPEED,
  cornerAt,
  directionCorner,
  isSideEdge,
  quadrantCorner,
  stepAxis,
  type DockSide,
  type LauncherDock,
  type LauncherSpot,
  type TriggerCoords,
  type TriggerCorner,
} from './spot.js'

const STALE_RELEASE_MS = 50
const FRAME_MS = 16

type DragState = {
  dragging: boolean
  moved: boolean
  carrying: boolean
  carriedBox: DOMRect | null
  startX: number
  startY: number
  startPosX: number
  startPosY: number
  activePointer: number | undefined
  startPinnedCorner: TriggerCorner | null
  releaseLayer: (() => void) | null
}

type Fling = {lastX: number; lastY: number; lastT: number; vx: number; vy: number; frame: number | undefined}

export function createLauncherGesture(options: {
  spot: LauncherSpot
  dock: LauncherDock
  shared: LauncherDrag
  layers: LayerStack
  onTuck: () => void
}) {
  const {spot, dock, shared} = options
  const {element, coords, setCoords, setPinnedCorner, hotCorner, setHotCorner, setHoverEdge, setHotSide} = spot

  const drag: DragState = {
    dragging: false,
    moved: false,
    carrying: false,
    carriedBox: null,
    startX: 0,
    startY: 0,
    startPosX: 0,
    startPosY: 0,
    activePointer: undefined,
    startPinnedCorner: null,
    releaseLayer: null,
  }
  const fling: Fling = {lastX: 0, lastY: 0, lastT: 0, vx: 0, vy: 0, frame: undefined}

  const cancelThrow = (): void => {
    if (fling.frame === undefined) return
    cancelAnimationFrame(fling.frame)
    fling.frame = undefined
  }

  const dockTo = (at: DockSide): void => {
    setPinnedCorner(drag.startPinnedCorner)
    setHotCorner(null)
    setHoverEdge(null)
    setHotSide(null)
    morph({
      parts: dock.parts(),
      change: () => {
        spot.setDockedEdge(at)
        if (!spot.cornered()) setCoords({x: drag.startPosX, y: drag.startPosY})
      },
    })
    spot.persist()
  }

  const magneticFallback = (el: HTMLElement): TriggerCorner =>
    drag.startPinnedCorner ??
    quadrantCorner({
      at: {x: drag.startPosX, y: drag.startPosY},
      size: el.getBoundingClientRect(),
      viewport: {width: viewportWidth(), height: viewportHeight()},
    })

  const releaseCapture = (): void => {
    const el = element()
    if (drag.activePointer !== undefined && el?.hasPointerCapture(drag.activePointer))
      el.releasePointerCapture(drag.activePointer)
    drag.activePointer = undefined
  }

  const holdEscape = (): void => {
    drag.releaseLayer?.()
    drag.releaseLayer = options.layers.register(() => true, false)
  }
  const dropEscape = (): void => {
    drag.releaseLayer?.()
    drag.releaseLayer = null
  }

  const cancelGesture = (): boolean => {
    if (drag.dragging) {
      drag.dragging = false
      fling.vx = 0
      fling.vy = 0
      spot.cancelHold()
      spot.hold.snoozed = null
      setHoverEdge(null)
      setHotSide(null)
      spot.setShiftMagnetic(false)
      releaseCapture()
      setHotCorner(null)
      setPinnedCorner(drag.startPinnedCorner)
      setCoords({x: drag.startPosX, y: drag.startPosY})
      drag.carrying = false
      shared.setCarriedFrom(null)
      spot.persist()
      dropEscape()
      return true
    }
    if (fling.frame === undefined) return false
    cancelThrow()
    spot.setShiftMagnetic(false)
    setHotCorner(null)
    spot.persist()
    dropEscape()
    return true
  }

  makeEventListener(
    window,
    'keydown',
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || drag.releaseLayer === null) return
      event.preventDefault()
      event.stopPropagation()
      cancelGesture()
    },
    {capture: true},
  )

  const startThrow = (): void => {
    cancelThrow()
    const launched = element()
    const thrownCorner = launched
      ? directionCorner({dx: fling.vx, dy: fling.vy, fallback: magneticFallback(launched), deadzone: 0})
      : null
    const tick = (): void => {
      const el = element()
      const current = coords()
      if (!el || !current) {
        fling.frame = undefined
        dropEscape()
        return
      }
      const edges = spot.bounds(el)
      const nextX = stepAxis({pos: current.x, vel: fling.vx, min: edges.minX, max: edges.maxX})
      const nextY = stepAxis({pos: current.y, vel: fling.vy, min: edges.minY, max: edges.maxY})
      fling.vx = nextX.vel
      fling.vy = nextY.vel
      const next = {x: nextX.pos, y: nextY.pos}
      setCoords(next)
      setHotCorner(spot.magneticActive() ? thrownCorner : cornerAt({at: next, bounds: edges}))
      if (Math.hypot(fling.vx, fling.vy) > MIN_SPEED) {
        fling.frame = requestAnimationFrame(tick)
        return
      }
      fling.frame = undefined
      dropEscape()
      spot.setShiftMagnetic(false)
      const corner = hotCorner()
      if (!corner) {
        spot.persist()
        return
      }
      spot.pinTo({corner, el})
    }
    fling.frame = requestAnimationFrame(tick)
  }

  const beginDrag = (input: {event: PointerEvent; carry?: DOMRect | null}): void => {
    const {event, carry = null} = input
    const el = element()
    const current = coords()
    if (!el || !current) return
    drag.carrying = carry !== null
    const own = el.getBoundingClientRect()
    drag.carriedBox = carry
      ? DOMRect.fromRect({
          x: Math.min(carry.left, own.left),
          y: Math.min(carry.top, own.top),
          width: Math.max(carry.right, own.right) - Math.min(carry.left, own.left),
          height: Math.max(carry.bottom, own.bottom) - Math.min(carry.top, own.top),
        })
      : null
    if (carry) shared.setCarriedFrom(current)
    if (!carry) shared.setPlainDrags((count) => count + 1)
    cancelThrow()
    spot.cancelHold()
    spot.hold.snoozed = null
    setHoverEdge(null)
    drag.startPinnedCorner = spot.pinnedCorner()
    setPinnedCorner(null)
    setHotCorner(null)
    drag.dragging = true
    drag.moved = false
    spot.setShiftMagnetic(event.shiftKey)
    drag.activePointer = event.pointerId
    drag.startX = event.clientX
    drag.startY = event.clientY
    drag.startPosX = current.x
    drag.startPosY = current.y
    fling.lastX = event.clientX
    fling.lastY = event.clientY
    fling.lastT = event.timeStamp
    fling.vx = 0
    fling.vy = 0
    holdEscape()
  }

  const carriedDelta = (input: {event: PointerEvent; box: DOMRect}): {dx: number; dy: number} => {
    const {event, box} = input
    return {
      dx: clamp(event.clientX - drag.startX, dock.gutter - box.left, viewportWidth() - dock.gutter - box.right),
      dy: clamp(event.clientY - drag.startY, dock.gutter - box.top, viewportHeight() - dock.gutter - box.bottom),
    }
  }

  const pointerDelta = (event: PointerEvent): {dx: number; dy: number} => {
    const box = drag.carrying ? drag.carriedBox : null
    if (box) return carriedDelta({event, box})
    return {dx: event.clientX - drag.startX, dy: event.clientY - drag.startY}
  }

  const passThreshold = (input: {dx: number; dy: number; el: HTMLElement}): void => {
    if (drag.moved || Math.hypot(input.dx, input.dy) <= DRAG_THRESHOLD) return
    drag.moved = true
    if (drag.activePointer !== undefined) input.el.setPointerCapture(drag.activePointer)
  }

  const nextCoords = (input: {dx: number; dy: number; el: HTMLElement}): TriggerCoords => {
    const at = {x: drag.startPosX + input.dx, y: drag.startPosY + input.dy}
    if (drag.carrying) return at
    const rect = input.el.getBoundingClientRect()
    return {
      x: clamp(at.x, -rect.width / 2, viewportWidth() - rect.width / 2),
      y: clamp(at.y, -rect.height / 2, viewportHeight() - rect.height / 2),
    }
  }

  const markTargets = (input: {event: PointerEvent; at: TriggerCoords; el: HTMLElement; dx: number; dy: number}) => {
    if (!drag.moved) {
      setHotSide(null)
      setHoverEdge(null)
      return null
    }
    const {event, at, el, dx, dy} = input
    const edge = spot.edgeOffScreen({at, el})
    const corner = edge ? null : spot.cornerFor({at, el, dx, dy, fallback: () => magneticFallback(el)})
    const sideHot = corner || spot.noSideDock() ? null : isSideEdge(edge) ? edge : spot.pointerSide(event.clientX)
    setHotSide(sideHot)
    setHoverEdge(sideHot ? null : edge)
    return corner
  }

  const markHotCorner = (corner: TriggerCorner | null): void => {
    if (corner !== spot.hold.snoozed) spot.hold.snoozed = null
    const hot = spot.hold.snoozed ? null : corner
    setHotCorner(hot)
    spot.cancelHold()
    if (hot) spot.armHoldTimer()
  }

  const trackFling = (event: PointerEvent): void => {
    const elapsed = event.timeStamp - fling.lastT
    if (elapsed > 0) {
      fling.vx = ((event.clientX - fling.lastX) / elapsed) * FRAME_MS
      fling.vy = ((event.clientY - fling.lastY) / elapsed) * FRAME_MS
    }
    fling.lastX = event.clientX
    fling.lastY = event.clientY
    fling.lastT = event.timeStamp
  }

  const onPointerMove = (event: PointerEvent): void => {
    if (!drag.dragging) return
    event.preventDefault()
    spot.setShiftMagnetic(event.shiftKey)
    const el = element()
    if (!el) return
    const {dx, dy} = pointerDelta(event)
    passThreshold({dx, dy, el})
    const at = nextCoords({dx, dy, el})
    setCoords(at)
    markHotCorner(markTargets({event, at, el, dx, dy}))
    trackFling(event)
  }

  const settleInBounds = (el: HTMLElement): void => {
    const current = coords()
    if (!current) return
    const edges = spot.bounds(el)
    setCoords({
      x: clamp(current.x, edges.minX, Math.max(edges.minX, edges.maxX)),
      y: clamp(current.y, edges.minY, Math.max(edges.minY, edges.maxY)),
    })
  }

  const endDrag = (input: {event: PointerEvent; canThrow: boolean}): void => {
    const {event, canThrow} = input
    if (!drag.dragging) return
    drag.dragging = false
    spot.cancelHold()
    spot.hold.snoozed = null
    setHoverEdge(null)
    const side = spot.hotSide()
    setHotSide(null)
    const el = element()
    releaseCapture()
    if (event.timeStamp - fling.lastT > STALE_RELEASE_MS || drag.carrying) {
      fling.vx = 0
      fling.vy = 0
    }
    const current = coords()
    drag.carrying = false
    drag.carriedBox = null
    shared.setCarriedFrom(null)
    if (side && drag.moved) {
      dropEscape()
      spot.setShiftMagnetic(false)
      dockTo(side)
      return
    }
    const edge = el && current && drag.moved ? spot.edgeOffScreen({at: current, el}) : null
    if (edge) {
      dropEscape()
      spot.hideToEdge(edge)
      options.onTuck()
      return
    }
    if (drag.moved && spot.side()) {
      spot.persist()
      spot.setDockedEdge(null)
    }
    const corner = hotCorner()
    if (corner && el) {
      dropEscape()
      spot.pinTo({corner, el})
      return
    }
    setHotCorner(null)
    if (el) settleInBounds(el)
    if (canThrow && drag.moved && Math.hypot(fling.vx, fling.vy) > MIN_SPEED) {
      startThrow()
      return
    }
    dropEscape()
    spot.setShiftMagnetic(false)
    spot.persist()
  }

  makeEventListener(window, 'pointermove', onPointerMove)
  makeEventListener(window, 'pointerup', (event: PointerEvent) => endDrag({event, canThrow: true}))
  makeEventListener(window, 'pointercancel', (event: PointerEvent) => endDrag({event, canThrow: false}))

  const consumeClick = (): boolean => {
    if (!drag.moved) return false
    drag.moved = false
    return true
  }

  onCleanup(() => {
    cancelThrow()
    dropEscape()
  })

  return {drag, fling, beginDrag, consumeClick}
}
