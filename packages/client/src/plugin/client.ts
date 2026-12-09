import {z} from 'zod'
import type {PlainLog} from '@internal/log'
import type {EngineClient} from '../connection/rpc-client.js'
import {contract} from '@conciv/protocol'
import * as SharedEvents from './shared-events.js'
import type {ConcivEvent} from './events.js'
import {makeRpc, type RpcApi} from './rpc.js'

export type ClientConnectionStatus = 'connected' | 'connecting' | 'reconnecting'

export type ClientConnectionOptions = {
  readonly server: () => string
  readonly log: PlainLog
}

type ClientConnection = {
  status: () => ClientConnectionStatus
  on: (listener: (status: ClientConnectionStatus) => void) => () => void
}

export function make(
  raw: EngineClient,
  options: ClientConnectionOptions,
): Omit<EngineClient, 'event'> & {
  rpc: RpcApi & {call: EngineClient['plugin']['invoke']}
  event: ReturnType<typeof SharedEvents.make<ConcivEvent>>
  connection: ClientConnection
} {
  const connection = makeConnection()
  const events = SharedEvents.make((signal, onActivity) => received(raw, signal, onActivity, connection.set))
  const groups = {
    auth: raw.auth,
    sessions: raw.sessions,
    tabs: raw.tabs,
    settings: raw.settings,
    drafts: raw.drafts,
    markers: raw.markers,
    chat: raw.chat,
    registry: raw.registry,
    meta: raw.meta,
    skill: raw.skill,
    agent: raw.agent,
    fs: raw.fs,
    plugin: raw.plugin,
    credential: raw.credential,
    integration: raw.integration,
    experimental: raw.experimental,
    event: raw.event,
    logs: raw.logs,
    history: raw.history,
    runs: raw.runs,
  } satisfies {readonly [Group in keyof typeof contract]: EngineClient[Group]}
  return {
    ...groups,
    rpc: Object.assign(makeRpc({raw, events, server: options.server, log: options.log}), {call: raw.plugin.invoke}),
    event: events,
    connection: {status: connection.status, on: connection.on},
  }
}

function makeConnection() {
  const changes = new EventTarget()
  const current: {status: ClientConnectionStatus} = {status: 'connecting'}
  return {
    status: () => current.status,
    on(listener: (status: ClientConnectionStatus) => void) {
      const changed = () => listener(current.status)
      changes.addEventListener('change', changed)
      return () => changes.removeEventListener('change', changed)
    },
    set(status: ClientConnectionStatus) {
      if (current.status === status) return
      current.status = status
      changes.dispatchEvent(new Event('change'))
    },
  }
}

const UntrustedSchema = z.object({code: z.literal('UNAUTHORIZED')})

async function* received(
  raw: EngineClient,
  signal: AbortSignal,
  onActivity: () => void,
  setStatus: (status: ClientConnectionStatus) => void,
) {
  signal.addEventListener('abort', () => setStatus('connecting'), {once: true})
  const onRetry = ({error}: {error: unknown}): void =>
    setStatus(UntrustedSchema.safeParse(error).success ? 'connecting' : 'reconnecting')
  for await (const event of await raw.event.subscribe(undefined, {signal, context: {onRetry}})) {
    onActivity()
    if (event.type === 'server.heartbeat') continue
    if (event.type === 'server.connected') setStatus('connected')
    yield event as ConcivEvent
  }
}
