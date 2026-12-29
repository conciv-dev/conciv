type CacheFactory = () => unknown

// oxlint-disable-next-line conciv/no-module-state
const caches = new WeakMap<CacheFactory, unknown>()

export function unstable_getCacheForType(factory: CacheFactory): unknown {
  if (!caches.has(factory)) caches.set(factory, factory())
  return caches.get(factory)
}
