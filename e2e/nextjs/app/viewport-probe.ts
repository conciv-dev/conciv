const phone = typeof window === 'undefined' ? undefined : window.matchMedia('(max-width: 480px)')

const listeners = new Set<() => void>()

let changes = 0

phone?.addEventListener('change', () => {
  changes += 1
  for (const listener of listeners) listener()
})

export function subscribeToPhoneQuery(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function readPhoneQuery(): string {
  return `${phone?.matches ? 'phone' : 'desktop'} after ${changes} change${changes === 1 ? '' : 's'}`
}
