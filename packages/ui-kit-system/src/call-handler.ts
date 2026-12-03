import type {JSX} from 'solid-js'

function callHandler<T, E extends Event>({
  handler,
  event,
}: {
  handler: JSX.EventHandlerUnion<T, E> | undefined
  event: Parameters<JSX.EventHandler<T, E>>[0]
}): unknown {
  if (typeof handler === 'function') {
    return handler(event)
  }
  return handler?.[0](handler[1], event)
}

export {callHandler}
