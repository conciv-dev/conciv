import type {WebStorage} from '../../src/storage-history.js'

export function mapStorage(seed: Record<string, string> = {}): WebStorage {
  const values = new Map(Object.entries(seed))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}
