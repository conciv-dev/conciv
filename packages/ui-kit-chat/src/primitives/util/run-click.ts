import type {JSX} from 'solid-js'

type ButtonClickEvent = Parameters<JSX.EventHandler<HTMLButtonElement, MouseEvent>>[0]

export function runClick({
  handler,
  event,
  fallback,
}: {
  handler: JSX.EventHandlerUnion<HTMLButtonElement, MouseEvent> | undefined
  event: ButtonClickEvent
  fallback?: (event: ButtonClickEvent) => unknown
}): unknown {
  if (handler === undefined) {
    return fallback?.(event)
  }
  if (typeof handler === 'function') {
    return handler(event)
  }
  return handler[0](handler[1], event)
}
