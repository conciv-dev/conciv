export function hostFocusTarget(widgetContainer: HTMLElement, layer?: ParentNode): HTMLElement | null {
  const ours = (node: Element): boolean => widgetContainer.contains(node) || layer?.contains(node) === true
  let active: Element | null = document.activeElement
  while (active) {
    if (ours(active)) return null
    const inner = active.shadowRoot?.activeElement
    if (!inner) break
    active = inner
  }
  if (!(active instanceof HTMLElement)) return null
  if (active === document.body) return null
  return active
}
