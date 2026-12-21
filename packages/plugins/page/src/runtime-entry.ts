import {instrument} from 'bippy'

declare global {
  interface Window {
    __concivHooks?: Record<string, {error?: unknown}>
  }
}

const PLUGIN = 'conciv.page'

if (typeof document !== 'undefined') {
  const hooks = (window.__concivHooks ??= {})

  try {
    instrument({})
    hooks[PLUGIN] = {}
  } catch (error) {
    hooks[PLUGIN] = {error}
  }
}
