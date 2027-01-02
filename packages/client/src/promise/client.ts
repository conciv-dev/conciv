import {z} from 'zod'
import type {Log} from 'evlog'
import type {ConcivEvent} from './events.js'
import {makeRpc, type RpcApi} from './rpc.js'
import * as SharedEvents from './shared-events.js'
import {type EngineClient, rpcGroups} from './engine-client.js'

export type ClientConnectionStatus = 'connected' | 'connecting' | 'reconnecting'

export type ClientConnectionOptions = {
  readonly server: () => string
  readonly log?: Log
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
  return {
    ...rpcGroups(raw),
    rpc: Object.assign(makeRpc(raw, events, options.server, {log: options.log}), {call: raw.plugin.invoke}),
    event: events,
    connection: {status: connection.status, on: connection.on},
  }
}

export type ConcivClient = ReturnType<typeof make>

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
