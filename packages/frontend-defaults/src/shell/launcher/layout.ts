import {createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import {createTimer} from '@solid-primitives/timer'
import {Debouncer} from '@tanstack/pacer'
import {isSheetBox} from '@internal/frontend-app-api/lib/media-query'
import {usePageHost} from '../../app/page-host-provider.js'

export type Size = {width: number; height: number}
export type Box = {left: number; top: number; width: number; height: number}

const RELEASE_MS = 150
const FOCUS_CHECK_MS = 250

type HoldAt = {launcher: Element; pointerInside: boolean; holds: (active: Element) => boolean}

export function remToPx(rem: number): number {
  return rem * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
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
  const page = usePageHost()
  const viewport = createMemo((): Size => ({width: page.width(), height: page.height()}))
  const narrow = createMemo(() => isSheetBox(viewport(), remToPx(1)))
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
    settled: page.settled,
    narrow,
    held,
    hold,
  }
}

export type LauncherLayout = ReturnType<typeof createLauncherLayout>
