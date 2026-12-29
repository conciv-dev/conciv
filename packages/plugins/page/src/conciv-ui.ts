import {PLUGIN_OVERLAY_ATTR} from '@conciv/types/ui-types'

export const CONCIV_UI_SELECTOR = `[data-conciv-root], [${PLUGIN_OVERLAY_ATTR}], [data-conciv-fonts], [data-conciv-properties], [data-conciv-toast]`

function concivAncestor(node: Node): boolean {
  let current: Node | null = node
  for (let depth = 0; current !== null && depth < 1000; depth++) {
    if (current instanceof Element && current.closest(CONCIV_UI_SELECTOR) !== null) return true
    const tree = current.getRootNode()
    if (!(tree instanceof ShadowRoot)) return false
    current = tree.host
  }
  return false
}

export function outsideConcivUi(container: unknown): boolean {
  return container instanceof Node && !concivAncestor(container)
}
