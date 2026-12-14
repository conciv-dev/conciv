import {makeEventListener} from '@solid-primitives/event-listener'

export function recordResizeLoops(): () => string[] {
  const loops: string[] = []
  const stopListening = makeEventListener(window, 'error', (event) => {
    if (event.message.includes('ResizeObserver loop')) loops.push(event.message)
  })
  return () => {
    stopListening()
    return loops
  }
}
