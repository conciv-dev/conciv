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

export type FocusReturn = {capture: () => void; restore: () => void; focusPart: () => void}

export function createFocusReturn(parts: {
  widget: () => HTMLElement | undefined
  tab: () => HTMLButtonElement | null
  fab: () => HTMLButtonElement | undefined
}): FocusReturn {
  let held: HTMLElement | null = null
  let pending = false
  const restore = () => {
    const captured = held
    held = null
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
  const focusPart = () => {
    if (!pending) return
    pending = false
    parts.fab()?.focus()
  }
  const capture = () => {
    const widget = parts.widget()
    held = widget ? hostFocusTarget(widget) : null
  }
  return {capture, restore, focusPart}
}
