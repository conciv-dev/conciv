import {createMemo, on, onCleanup, type Accessor} from 'solid-js'
import {useQuery, type ConcivClient, type QueryClient, type QueryUtils} from '@conciv/client'
import type {Log} from 'evlog'

type EngineSessionsInput = {
  readonly client: ConcivClient
  readonly utils: QueryUtils
  readonly queryClient: QueryClient
  readonly server: Accessor<string>
  readonly forget: (sessionId: string) => void
  readonly refreshSearch: () => void
  readonly log: Log
}

async function forgetDeleted(input: EngineSessionsInput, signal: AbortSignal): Promise<void> {
  try {
    for await (const event of input.client.event.subscribe({signal})) {
      if (event.type === 'session.deleted') input.forget(event.data.sessionID)
    }
  } catch (error) {
    if (!signal.aborted) input.log.error({message: 'stopped reading session deletions', action: 'sessions', error})
  }
}

function followIndexChanges(input: EngineSessionsInput) {
  const changes = useQuery(
    () => ({...input.utils.sessions.changes.liveOptions(), enabled: input.server() !== ''}),
    () => input.queryClient,
  )
  return createMemo(
    on(
      () => changes.data?.version,
      (version, previous) => {
        if (previous !== undefined && version !== undefined && version !== previous) input.refreshSearch()
      },
    ),
  )
}

function followDeletions(input: EngineSessionsInput) {
  return createMemo(
    on(input.server, (server) => {
      if (server === '') return
      const subscription = new AbortController()
      onCleanup(() => subscription.abort())
      void forgetDeleted(input, subscription.signal)
    }),
  )
}

export function followEngineSessions(input: EngineSessionsInput): void {
  followIndexChanges(input)
  followDeletions(input)
}
