import {usePageHost} from '../app/page-host-provider.js'
import {makeEventListener} from '@solid-primitives/event-listener'

function insideWidget(root: Node, node: Node): boolean {
  let reached: Node | null = node
  while (reached !== null) {
    if (reached === root || root.contains(reached)) return true
    const above = reached.getRootNode()
    reached = above instanceof ShadowRoot ? above.host : null
  }
  return false
}

function cameFromInside(root: ShadowRoot | Document, leaving: EventTarget | null): boolean {
  if (leaving instanceof Node) return insideWidget(root, leaving)
  return root instanceof Document
}

export function refuseStolenFocus(): void {
  const root = usePageHost().root
  let readerIsHere = document.hasFocus()
  const readerActed = (event: Event): void => {
    if (event.isTrusted) readerIsHere = true
  }
  makeEventListener(document, 'pointerdown', readerActed, true)
  makeEventListener(document, 'keydown', readerActed, true)
  makeEventListener(window, 'blur', () => {
    readerIsHere = false
  })
  makeEventListener(
    root,
    'focusin',
    (event: Event) => {
      if (readerIsHere || !(event instanceof FocusEvent)) return
      if (cameFromInside(root, event.relatedTarget)) return
      const taking = event.composedPath()[0]
      if (taking instanceof HTMLElement) taking.blur()
    },
    true,
  )
}
