const injected = () => {
  if (new URLSearchParams(window.location.search).has('hook')) throw new Error('hook-boom: the hook exploded')
}

export const definition = {enforce: 'pre', injected: [injected]}

if (typeof document !== 'undefined') {
  const hooks = (window.__concivHooks ??= {})
  const record = (hooks['hook-boom'] ??= {})
  const write = (level) => (fields) => void (record.logs ??= []).push({level, ...fields})
  const ctx = {id: 'hook-boom', log: {error: write('error'), warn: write('warn'), info: write('info')}}

  try {
    for (const inject of definition.injected) inject(ctx)
  } catch (error) {
    record.error = error
  }
}
