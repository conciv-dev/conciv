import {getOwner, runWithOwner, untrack} from 'solid-js'
import {createMutationObserver} from '@solid-primitives/mutation-observer'

const PAGE_TREE: MutationObserverInit = {childList: true, subtree: true}

export function whenHostIsInPage(element: HTMLDivElement, start: (element: HTMLDivElement) => void): void {
  const owner = getOwner()
  const launch = (): void => {
    observation.stop()
    if (owner) runWithOwner(owner, () => untrack(() => start(element)))
    else start(element)
  }
  const [observe, observation] = createMutationObserver([], PAGE_TREE, () => {
    if (element.isConnected) launch()
  })
  if (element.isConnected) launch()
  else observe(document)
}
