export type PageHookLine = {readonly level: string; readonly message: string; readonly error?: unknown}

declare global {
  interface Window {
    __concivHooks?: Record<string, {error?: unknown; logs?: PageHookLine[]}>
  }
}

export const PAGE_HOOKS_GLOBAL = '__concivHooks'

/**
 * Runs a plugin's hooks on the host page and records the attempt under the plugin's id, where the app drains it: an
 * empty record when they ran, the error when they threw. A throw costs the plugin its hooks and nothing else, because
 * the page has no conciv yet to report it to. The half the compiler emits writes the same record inline.
 *
 * @param id - The plugin's id, the one its engine part declares.
 * @param run - The hooks to run.
 */
export function recordPageHooks(id: string, run: () => void): void {
  if (typeof document === 'undefined') return

  const hooks = (window.__concivHooks ??= {})

  try {
    run()
    hooks[id] = {}
  } catch (error) {
    hooks[id] = {error}
  }
}

/**
 * Reads what a plugin's hooks did on the page before the app existed: whether they ran, so the app does not run them
 * a second time, and the error they caught, which it reports. Reading takes the error, so it is reported once.
 *
 * @param id - The plugin's id.
 * @returns Whether the hooks ran on the page, and the error they caught.
 */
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
