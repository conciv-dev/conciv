import {createMemo, createReaction, type Accessor} from 'solid-js'
import type {Boxes} from '../shell/launcher/boxes.js'

export function hostFocusTarget(widgetContainer: HTMLElement): HTMLElement | null {
  let active: Element | null = document.activeElement
  while (active) {
    if (widgetContainer.contains(active)) return null
    const inner = active.shadowRoot?.activeElement
    if (!inner) break
    active = inner
  }
  if (!(active instanceof HTMLElement)) return null
  if (active === document.body) return null
  return active
}

export type FocusReturn = {
  capture: () => void
  release: () => () => void
  focusPart: () => void
  whenPartShows: (docked: boolean) => void
}

export function createFocusReturn(parts: {
  widget: () => HTMLElement | undefined
  tab: () => HTMLButtonElement | null
  fab: () => HTMLButtonElement | undefined
  boxes: Accessor<Boxes>
}): FocusReturn {
  let held: HTMLElement | null = null
  let pending = false
  const tabShown = createMemo(() => parts.boxes().tab?.shown === true)
  const launcherVisible = createMemo(() => parts.boxes().launcher.shown)
  const focusWhenShown = createReaction(() => (tabShown() ? parts.tab() : parts.fab())?.focus())
  const whenPartShows = (docked: boolean) => focusWhenShown(docked ? tabShown : launcherVisible)
  const release = () => {
    const captured = held
    held = null
    return () => {
      if (captured?.isConnected) {
        captured.focus()
        return
      }
      const tab = parts.tab()
      if (tab?.isConnected) {
        tab.focus()
        return
      }
      const fab = parts.fab()
      if (fab?.isConnected) {
        fab.focus()
        return
      }
      pending = true
    }
  }
  const focusPart = () => {
    if (!pending) return
    pending = false
    parts.fab()?.focus()
  }
  const capture = () => {
    const widget = parts.widget()
    held = widget ? hostFocusTarget(widget) : null
  }
  return {capture, release, focusPart, whenPartShows}
}
