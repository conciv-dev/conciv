import {onCleanup} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {ChatSessionConnection} from './chat-session.js'
import type {MessageHandoff} from '@conciv/types/chat-types'
import {type Handoff, HandoffSchema, transitionHandoff} from './handoff-machine.js'

const CHECK_DELAY_MS = 5000

function read(key: string): Handoff {
  const raw = window.sessionStorage.getItem(key)
  if (raw === null) return null
  try {
    return HandoffSchema.parse(JSON.parse(raw))
  } catch (error) {
    window.sessionStorage.removeItem(key)
    throw error
  }
}

type Session = {
  refresh: ChatSessionConnection['refresh']
  remove: (messageId: string) => void
}

export function createHandoff(sessionId: string, session: Session) {
  const key = `conciv-handoff:${sessionId}`
  const [status, setStatus] = createStore({busy: false})
  let current: Handoff = null
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let restore: Parameters<MessageHandoff['listen']>[0] | undefined
  let live: object | undefined
  let failures = 0

  function reportFailures() {
    if (failures > 1) reportError(new Error(`Message delivery history checks failed ${failures} times`))
    failures = 0
  }

  function publish() {
    if (disposed) return
    if (current?.phase === 'returning' && restore) {
      const {id, message} = current
      try {
        restore(message, live)
      } catch (error) {
        reportError(error)
      }
      dispatch({type: 'release', id})
      return
    }
    setStatus('busy', current !== null && current.phase !== 'sending')
    try {
      if (current) window.sessionStorage.setItem(key, JSON.stringify(current))
      else window.sessionStorage.removeItem(key)
    } catch (error) {
      reportError(error)
    }
  }

  function dispatch(input: Parameters<typeof transitionHandoff>[0], draft?: object) {
    if (disposed) return
    const next = transitionHandoff(input, current)
    if (next === current) return
    if (next === null || next.phase === 'returning') reportFailures()
    if (next === null || draft) live = draft
    current = next
    clearTimeout(timer)
    publish()
  }

  function retry(id: string, settled: boolean) {
    clearTimeout(timer)
    timer = setTimeout(() => void check(id, settled), CHECK_DELAY_MS)
  }

  async function lookup(sent: Extract<Handoff, {runId: string}>, stale: () => boolean) {
    let page = await session.refresh()
    const active = page.activeRun?.runId === sent.runId
    while (!stale()) {
      if (page.messages.some((message) => message.id === sent.messageId && message.role === 'user')) return 'found'
      if (!page.page?.truncated) return active ? 'pending' : 'missing'
      page = await session.refresh(page.page.cursor)
    }
    return 'pending'
  }

  async function check(id: string, settled = false): Promise<boolean> {
    dispatch({type: 'check', id})
    const sent = current
    if (disposed || sent?.id !== id || sent.phase !== 'checking') return false
    const stale = () => disposed || current !== sent
    try {
      const result = await lookup(sent, stale)
      if (stale()) return false
      const outcome = result === 'missing' && !settled ? 'pending' : result
      dispatch({type: 'history', id, result: outcome})
      if (outcome === 'pending') retry(id, settled)
      if (outcome === 'missing') session.remove(sent.messageId)
      return outcome === 'missing'
    } catch (error) {
      if (!stale()) {
        if (++failures === 1) reportError(error)
        retry(id, settled)
      }
    }
    return false
  }

  const handoff: MessageHandoff = {
    busy: () => status.busy,
    hold: (message, draft) => {
      const id = crypto.randomUUID()
      dispatch({type: 'hold', id, message}, draft)
      return id
    },
    prepare: (id, message, draft) => {
      dispatch({type: 'prepare', id, message}, draft)
      return !disposed && current?.id === id && current.phase === 'ready'
    },
    finish: (id, failed) => dispatch({type: failed ? 'return' : 'release', id}),
    listen: (listener) => {
      restore = listener
      if (current?.phase === 'returning') publish()
      return () => {
        if (restore === listener) restore = undefined
      }
    },
  }
  onCleanup(() => {
    disposed = true
    live = undefined
    reportFailures()
    clearTimeout(timer)
  })
  try {
    current = read(key)
    if (current) {
      dispatch({type: 'reopen', id: current.id})
      if (current.phase === 'checking') void check(current.id, true)
    }
  } catch (error) {
    reportError(error)
  }

  return {
    handoff,
    ready: () => (current?.phase === 'ready' ? current.id : undefined),
    send: (messageId: string, runId: string) => {
      if (current?.phase !== 'ready') return
      const {id} = current
      dispatch({type: 'send', id, messageId, runId})
      retry(id, false)
    },
    received: (receipt: {runId: string; messageId: string}) => dispatch({type: 'received', ...receipt}),
    settled: (id: string) => check(id, true),
  }
}
