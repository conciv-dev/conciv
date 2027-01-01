import type {Log} from 'evlog'
import {useQuery} from '@conciv/client/solid'
import {type Accessor, onCleanup} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {ConnectedEngine} from '../app/platform.js'
import type {ConcivClient, QueryUtils} from '@conciv/client'

type EngineSessionsInput = {
  readonly client: ConcivClient
  readonly utils: QueryUtils
  readonly engine: Accessor<ConnectedEngine | undefined>
  readonly forget: (sessionId: string) => void
  readonly refreshSearch: () => void
  readonly log: Log
}

async function forgetDeleted(input: EngineSessionsInput, signal: AbortSignal): Promise<void> {
  try {
    for await (const event of input.client.event.subscribe({signal})) {
      if (signal.aborted) return
      if (event.type === 'session.deleted') input.forget(event.data.sessionID)
    }
  } catch (error) {
    if (!signal.aborted) input.log.error({message: 'stopped reading session deletions', action: 'sessions', error})
  }
}

function followIndexChanges(input: EngineSessionsInput): void {
  const changes = useQuery(() => ({
    ...input.utils.sessions.changes.liveOptions(),
    enabled: input.engine() !== undefined,
    networkMode: 'always',
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  }))
  createKeyed(
    () => changes.error,
    (error) => input.log.error({message: 'stopped following the session search index', action: 'sessions', error}),
  )
  createKeyed(input.engine, () => {
    const baseline = {pending: true}
    createKeyed(
      () => changes.data?.version,
      () => {
        if (baseline.pending) baseline.pending = false
        else input.refreshSearch()
      },
    )
  })
}

function followDeletions(input: EngineSessionsInput): void {
  createKeyed(input.engine, () => {
    const subscription = new AbortController()
    onCleanup(() => subscription.abort())
    void forgetDeleted(input, subscription.signal)
  })
}

export function followEngineSessions(input: EngineSessionsInput): void {
  followIndexChanges(input)
  followDeletions(input)
}
