export function lazy<T>(fn: () => T) {
  let loaded: {value: T} | undefined
  return (): T => (loaded ??= {value: fn()}).value
}
