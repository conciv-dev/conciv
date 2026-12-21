function renderersOf(hook: unknown): number | undefined {
  if (typeof hook !== 'object' || hook === null) return undefined
  const renderers: unknown = Reflect.get(hook, 'renderers')
  return renderers instanceof Map ? renderers.size : undefined
}

const atLoad =
  typeof window === 'undefined' ? undefined : renderersOf(Reflect.get(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__'))

export function readHookAtLoad(): string {
  return atLoad === undefined ? 'absent' : `installed, ${atLoad} renderer${atLoad === 1 ? '' : 's'}`
}
