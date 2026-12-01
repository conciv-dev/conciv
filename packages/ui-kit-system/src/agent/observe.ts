import type {ObservedChange, Registry} from './registry.js'

function observe({
  registry,
  listener,
  within,
  live,
}: {
  registry: Registry
  listener: (change: ObservedChange) => void
  within?: Element | (() => Element | null | undefined)
  live?: boolean
}) {
  if (!within) {
    return registry.listen({listener: (change) => listener(change), live})
  }
  return registry.listen({
    listener: (change, parts) => {
      const root = typeof within === 'function' ? within() : within
      if (root && parts.some((part) => root.contains(part.el))) {
        listener(change)
      }
    },
    live,
  })
}

function elementOf({registry, ref}: {registry: Registry; ref: string}) {
  const elements = registry.elementsOf(ref)
  return elements.find((el) => !elements.some((other) => other !== el && other.contains(el))) ?? elements[0]
}

export {elementOf, observe, type ObservedChange}
