const beforeRegister = () => {
  if (new URLSearchParams(window.location.search).has('early')) throw new Error('early-boom: the early half exploded')
}

export const definition = {enforce: 'pre', beforeRegister}

if (typeof document !== 'undefined') {
  const early = (window.__concivEarly ??= {})

  try {
    beforeRegister({})
    early['early-boom'] = {}
  } catch (error) {
    early['early-boom'] = {error}
  }
}
