import {createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import {createMediaQuery} from '@solid-primitives/media'
import {createWindowSize, getWindowSize} from '@solid-primitives/resize-observer'
import {createTimer} from '@solid-primitives/timer'
import {Debouncer} from '@tanstack/pacer'
import {SHEET_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'

export type Size = {width: number; height: number}
export type Box = {left: number; top: number; width: number; height: number}

const RELEASE_MS = 150
const FOCUS_CHECK_MS = 250

type HoldAt = {launcher: Element; pointerInside: boolean; holds: (active: Element) => boolean}

function viewportWidth(): number {
  return document.documentElement.clientWidth || window.innerWidth
}

export function viewportHeight(): number {
  return document.documentElement.clientHeight || window.innerHeight
}

export function remToPx(rem: number): number {
  return rem * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
}

function sameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height
}

function activeWithin(launcher: Element): Element | null {
  const root = launcher.getRootNode()
  if (root instanceof ShadowRoot) return document.activeElement === root.host ? root.activeElement : null
  return document.activeElement
}

function focusHolds(at: HoldAt): boolean {
  const active = activeWithin(at.launcher)
  return !!active && at.launcher.contains(active) && active.matches(':focus-visible') && at.holds(active)
}

export function createLauncherLayout() {
  const windowSize = createWindowSize()
  const viewport = createMemo(
    (): Size => {
      const resized = {width: windowSize.width, height: windowSize.height}
      return {width: viewportWidth() || resized.width, height: viewportHeight() || resized.height}
    },
    undefined,
    {equals: sameSize},
  )
  const knowsWindow = (): boolean => untrack(() => sameSize(windowSize, getWindowSize()))
  const narrow = createMediaQuery(SHEET_MEDIA_QUERY)
  const [held, setHeld] = createSignal(false)
  const [focusCheck, setFocusCheck] = createSignal<HoldAt | null>(null)

  const release = new Debouncer(() => setHeld(false), {wait: RELEASE_MS})
  onCleanup(() => release.cancel())

  const hold = (at: HoldAt): void => {
    release.cancel()
    setFocusCheck(null)
    if (at.pointerInside) {
      setHeld(true)
      return
    }
    if (focusHolds(at)) {
      setHeld(true)
      setFocusCheck(at)
      return
    }
    release.maybeExecute()
  }

  createTimer(
    () => {
      const at = untrack(focusCheck)
      if (at && !focusHolds(at)) hold({...at, pointerInside: at.launcher.matches(':hover')})
    },
    () => (focusCheck() ? FOCUS_CHECK_MS : false),
    setInterval,
  )

  return {
    viewport,
    knowsWindow,
    narrow,
    held,
    hold,
  }
}

export type LauncherLayout = ReturnType<typeof createLauncherLayout>
