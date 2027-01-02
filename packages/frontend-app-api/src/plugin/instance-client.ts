import {mergeProps} from 'solid-js'
import type {ConcivClient, RpcApi} from '@conciv/client'
import type {ServerRef, Servers, SessionRef, Sessions, ShellTab, Tabs} from '@conciv/frontend-plugin-api'

interface InstanceClient {
  client(source: ConcivClient): ConcivClient
  session<T extends SessionRef>(value: T | undefined): T | undefined
  sessions(source: Sessions): Sessions
  servers(source: Servers): Servers
  tabs(source: Tabs): Tabs
}

function cached<T extends object>(wrap: (value: T) => T) {
  const cache = new WeakMap<T, T>()
  return (value: T) => {
    const existing = cache.get(value)
    if (existing) return existing
    const result = wrap(value)
    cache.set(value, result)
    return result
  }
}

export function createInstanceClient(pluginId: string, lifetime: AbortSignal): InstanceClient {
  const owner = {id: pluginId, signal: lifetime}
  const client = cached<ConcivClient>((source) => {
    const rpc: RpcApi = (definition) => source.rpc(definition, owner)
    return {...source, rpc: Object.assign(rpc, {call: source.rpc.call})}
  })

  const server = cached<ServerRef>((ref) =>
    mergeProps(ref, {
      get client() {
        return client(ref.client)
      },
    }),
  )
  const session = cached<SessionRef>((ref) =>
    mergeProps(ref, {
      get server() {
        return server(ref.server)
      },
    }),
  )
  const tab = cached<ShellTab>((ref) =>
    mergeProps(ref, {
      get session() {
        return optionalSession(ref.session)
      },
    }),
  )

  function optionalSession<T extends SessionRef>(value: T | undefined): T | undefined
  function optionalSession(value: SessionRef | undefined) {
    return value && session(value)
  }

  return {
    client,
    session: optionalSession,
    sessions: (source: Sessions): Sessions => ({
      list: () => source.list().map(session),
      current: () => optionalSession(source.current()),
      attached: () => optionalSession(source.attached()),
    }),
    servers: (source: Servers): Servers => ({
      list: () => source.list(),
      get(id) {
        const ref = source.get(id)
        return ref && server(ref)
      },
    }),
    tabs: (source: Tabs): Tabs => ({...source, list: () => source.list().map(tab)}),
  }
}
