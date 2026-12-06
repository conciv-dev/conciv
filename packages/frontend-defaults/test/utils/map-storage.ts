import type {WebStorage} from '@internal/storage-history'

export function mapStorage(seed: Record<string, string> = {}): WebStorage & {values: Map<string, string>} {
  const values = new Map(Object.entries(seed))
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

export function unreadableStorage(): WebStorage & {values: Map<string, string>} {
  const storage = mapStorage()
  return {
    ...storage,
    getItem: () => {
      throw new DOMException('refused', 'SecurityError')
    },
  }
}
