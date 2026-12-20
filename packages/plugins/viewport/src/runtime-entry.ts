import {install} from './runtime.js'

declare global {
  interface Window {
    __concivEarly?: Record<string, {error?: unknown}>
  }
}

if (typeof document !== 'undefined') {
  const early = (window.__concivEarly ??= {})

  try {
    install()
    early.viewport = {}
  } catch (error) {
    early.viewport = {error}
  }
}
