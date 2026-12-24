const stampAtLoad = typeof window === 'undefined' ? 'server' : String(Reflect.get(window, '__concivPageStamp'))

export function subscribeToStamp(): () => void {
  return () => undefined
}

export function readStampAtLoad(): string {
  return stampAtLoad
}

export function readServerStamp(): string {
  return 'server'
}
