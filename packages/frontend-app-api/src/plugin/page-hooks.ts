type PageHookLine = {readonly level: string; readonly message: string; readonly error?: unknown}

declare global {
  interface Window {
    __concivHooks?: Record<string, {error?: unknown; logs?: PageHookLine[]}>
  }
}

export function drainPageHooks(id: string): {
  readonly ran: boolean
  readonly error: unknown
  readonly logs: readonly PageHookLine[]
} {
  const entry = typeof window === 'undefined' ? undefined : window.__concivHooks?.[id]

  if (entry === undefined) return {ran: false, error: undefined, logs: []}

  const error: unknown = entry.error
  const logs = entry.logs ?? []
  Reflect.deleteProperty(entry, 'error')
  Reflect.deleteProperty(entry, 'logs')

  return {ran: true, error, logs}
}
