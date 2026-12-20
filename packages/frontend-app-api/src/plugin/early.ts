declare global {
  interface Window {
    __concivEarly?: Record<string, {error?: unknown}>
  }
}

export function drainEarlyRegister(id: string): {readonly ran: boolean; readonly error: unknown} {
  const entry = typeof window === 'undefined' ? undefined : window.__concivEarly?.[id]

  if (entry === undefined) return {ran: false, error: undefined}

  const error: unknown = entry.error
  Reflect.deleteProperty(entry, 'error')

  return {ran: true, error}
}
