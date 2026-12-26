import {getOwner, onCleanup, runWithOwner, untrack} from 'solid-js'

export function whenHostIsInPage(element: HTMLDivElement, start: (element: HTMLDivElement) => void): void {
  const owner = getOwner()
  const launch = (): void => {
    if (owner) runWithOwner(owner, () => untrack(() => start(element)))
    else start(element)
  }
  if (element.isConnected) {
    launch()
    return
  }
  let frame = 0
  const poll = (): void => {
    if (element.isConnected) launch()
    else frame = requestAnimationFrame(poll)
  }
  frame = requestAnimationFrame(poll)
  onCleanup(() => cancelAnimationFrame(frame))
}
