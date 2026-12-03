import {z} from 'zod'
import {
  createHistory,
  parseHref,
  type NavigationBlocker,
  type ParsedHistoryState,
  type RouterHistory,
} from '@tanstack/history'

export type WebStorage = Pick<Storage, 'getItem' | 'setItem'>

const DEFAULT_KEY = 'conciv-history'
const MAX_ENTRIES = 100

const PersistedSchema = z.object({
  entries: z
    .array(
      z.object({
        href: z.string(),
        state: z.object({__TSR_index: z.number().int(), key: z.string().optional()}).loose().optional(),
      }),
    )
    .min(1),
  index: z.number().int(),
})

type Persisted = z.infer<typeof PersistedSchema>
type PersistedEntry = Persisted['entries'][number]

const EMPTY: Persisted = {entries: [{href: '/'}], index: 0}

function readPersisted(storage: WebStorage, key: string, onError: (error: unknown) => void): Persisted {
  try {
    const raw = storage.getItem(key)
    if (!raw) return EMPTY
    const parsed = PersistedSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      onError(parsed.error)
      return EMPTY
    }
    const excess = Math.max(parsed.data.entries.length - MAX_ENTRIES, 0)
    const entries = parsed.data.entries.slice(excess)
    return {entries, index: Math.min(Math.max(parsed.data.index - excess, 0), entries.length - 1)}
  } catch (error) {
    onError(error)
    return EMPTY
  }
}

function freshState(position: number): ParsedHistoryState {
  return {key: crypto.randomUUID().slice(0, 8), __TSR_index: position}
}

function rehydratedState(entry: PersistedEntry, position: number): ParsedHistoryState {
  return entry.state ? {...entry.state, __TSR_index: position} : freshState(position)
}

export type WebStorageHistory = RouterHistory & {restore: () => void; reset: (href: string) => void}

export function createWebStorageHistory(opts: {
  storage: WebStorage
  key?: string
  onError?: (error: unknown) => void
}): WebStorageHistory {
  const key = opts.key ?? DEFAULT_KEY
  const onError = opts.onError ?? (() => undefined)
  const entries: string[] = []
  const states: ParsedHistoryState[] = []
  let index = 0

  const persist = (): void => {
    try {
      const combined = entries.map((href, position) => ({href, state: states[position]}))
      opts.storage.setItem(key, JSON.stringify({entries: combined, index}))
    } catch (error) {
      onError(error)
    }
  }

  const trim = (): void => {
    if (entries.length <= MAX_ENTRIES) return
    const excess = entries.length - MAX_ENTRIES
    entries.splice(0, excess)
    states.splice(0, excess)
    index = Math.max(index - excess, 0)
    states.splice(0, states.length, ...states.map((state, position) => ({...state, __TSR_index: position})))
  }

  const read = (): void => {
    const persisted = readPersisted(opts.storage, key, onError)
    entries.splice(0, entries.length, ...persisted.entries.map((entry) => entry.href))
    states.splice(0, states.length, ...persisted.entries.map(rehydratedState))
    index = persisted.index
  }

  read()

  let blockers: Array<NavigationBlocker> = []

  const history = createHistory({
    getLocation: () => parseHref(entries[index] ?? '/', states[index]),
    getLength: () => entries.length,
    pushState: (path, state) => {
      if (index < entries.length - 1) {
        entries.splice(index + 1)
        states.splice(index + 1)
      }
      entries.push(path)
      states.push(state)
      index = entries.length - 1
      trim()
      persist()
    },
    replaceState: (path, state) => {
      entries[index] = path
      states[index] = state
      persist()
    },
    back: () => {
      index = Math.max(index - 1, 0)
      persist()
    },
    forward: () => {
      index = Math.min(index + 1, entries.length - 1)
      persist()
    },
    go: (n) => {
      index = Math.min(Math.max(index + n, 0), entries.length - 1)
      persist()
    },
    createHref: (path) => path,
    getBlockers: () => blockers,
    setBlockers: (next) => {
      blockers = next
    },
  })
  const restore = (): void => {
    read()
    history.notify({type: 'REPLACE'})
  }
  const reset = (href: string): void => {
    entries.splice(0, entries.length, href)
    states.splice(0, states.length, freshState(0))
    index = 0
    persist()
    history.notify({type: 'REPLACE'})
  }
  return Object.assign(history, {restore, reset})
}
