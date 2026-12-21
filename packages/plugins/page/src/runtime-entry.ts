import {instrument} from 'bippy'

declare global {
  interface Window {
    __concivEarly?: Record<string, {error?: unknown}>
  }
}

const PLUGIN = 'conciv.page'

if (typeof document !== 'undefined') {
  const early = (window.__concivEarly ??= {})

  try {
    instrument({})
    early[PLUGIN] = {}
  } catch (error) {
    early[PLUGIN] = {error}
  }
}
