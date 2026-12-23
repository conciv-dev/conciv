function renderersOf(hook: unknown): number | undefined {
  if (typeof hook !== 'object' || hook === null || !('renderers' in hook)) return undefined
  const renderers: unknown = hook.renderers
  return renderers instanceof Map ? renderers.size : undefined
}

const atLoad =
  '__REACT_DEVTOOLS_GLOBAL_HOOK__' in window ? renderersOf(window.__REACT_DEVTOOLS_GLOBAL_HOOK__) : undefined

export function readHookAtLoad(): string {
  return atLoad === undefined ? 'absent' : `installed, ${atLoad} renderer${atLoad === 1 ? '' : 's'}`
}
