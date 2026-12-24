const beforeRegister = () => {
  if (new URLSearchParams(window.location.search).has('hook')) throw new Error('hook-boom: the hook exploded')
}

export const definition = {enforce: 'pre', beforeRegister}

if (typeof document !== 'undefined') {
  const hooks = (window.__concivHooks ??= {})

  try {
    beforeRegister({})
    hooks['hook-boom'] = {}
  } catch (error) {
    hooks['hook-boom'] = {error}
  }
}
