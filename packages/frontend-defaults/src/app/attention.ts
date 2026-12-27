import type {Accessor} from 'solid-js'
import {createStore} from 'solid-js/store'

export type AttentionNotice = {
  readonly id: string
  readonly title: string
  readonly sessionId: string | undefined
  readonly until: 'settled' | 'seen'
}

export type Attention = {
  readonly notices: Accessor<readonly AttentionNotice[]>
  notify(notice: AttentionNotice): void
  clear(id: string): void
  seen(sessionId: string | undefined): void
}

function sameNotice(left: AttentionNotice, right: AttentionNotice): boolean {
  return (
    left.id === right.id &&
    left.title === right.title &&
    left.sessionId === right.sessionId &&
    left.until === right.until
  )
}

function seenOn(notice: AttentionNotice, sessionId: string | undefined): boolean {
  return notice.until === 'seen' && (notice.sessionId === undefined || notice.sessionId === sessionId)
}

export function createAttention(): Attention {
  const [store, setStore] = createStore<{notices: readonly AttentionNotice[]}>({notices: []})

  return {
    notices: () => store.notices,
    notify: (notice) =>
      setStore('notices', (current) =>
        current.some((entry) => sameNotice(entry, notice))
          ? current
          : [...current.filter((entry) => entry.id !== notice.id), notice],
      ),
    clear: (id) => setStore('notices', (current) => current.filter((entry) => entry.id !== id)),
    seen: (sessionId) => setStore('notices', (current) => current.filter((entry) => !seenOn(entry, sessionId))),
  }
}
