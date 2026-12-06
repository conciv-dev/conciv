export function listeners<T>() {
  const current = new Set<(value: T) => void>()
  return {
    watch: (listener: (value: T) => void) => {
      current.add(listener)
      return () => void current.delete(listener)
    },
    emit: (value: T) => {
      for (const listener of current) listener(value)
    },
    count: () => current.size,
  }
}
