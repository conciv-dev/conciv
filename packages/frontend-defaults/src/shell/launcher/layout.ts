import {createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import {createTimer} from '@solid-primitives/timer'
import {Debouncer} from '@tanstack/pacer'
import {isSheetBox} from '@internal/frontend-app-api/lib/media-query'
import {useWidgetBox} from '../../app/page-host-provider.js'
import {sameSize} from '../../app/widget-box.js'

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
  const box = useWidgetBox()
  const viewport = box.size
  const knowsBox = (): boolean => untrack(() => sameSize(box.size(), box.read()))
  const narrow = createMemo(() => isSheetBox(box.size(), remToPx(1)))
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
    knowsBox,
    narrow,
    held,
    hold,
  }
}

export type LauncherLayout = ReturnType<typeof createLauncherLayout>
