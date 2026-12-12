import {createMemo, createRenderEffect, untrack, type Accessor} from 'solid-js'
import {createKeyed, Server, type ServerEntry} from '@conciv/frontend-plugin-api'
import {usePluginHost, type createHost} from './host'
import {widgetPluginErrors} from '@conciv/errors'

type PluginServer = {readonly key: string; readonly plugin: string; readonly entry: ServerEntry}

export type ServerBinding = {readonly apiBase: string; readonly token: string | undefined}

export function usePluginServers() {
  const value = usePluginHost().widget?.servers

  if (!value) throw widgetPluginErrors.SERVERS_UNAVAILABLE()

  return value
}

export function createPluginServers(host: ReturnType<typeof createHost>, servers: boolean, apiBase: Accessor<string>) {
  host.gate({type: 'inventory.settled'})

  const sources = createMemo(() => host.items(Server).toSorted((a, b) => (a.value.order ?? 0) - (b.value.order ?? 0)))

  createRenderEffect(() => {
    if (host.ready() && sources().every((item) => item.value.ready || host.status(item.plugin) === 'failed'))
      host.gate({type: 'sources.settled'})
  })

  const entries = createMemo(() =>
    sources()
      .filter((item) => item.value.ready)
      .flatMap((item) =>
        item.value.entries.map((entry): PluginServer => ({
          key: `${item.plugin}:${entry.id}`,
          plugin: item.plugin,
          entry,
        })),
      ),
  )

  createKeyed(
    () => (servers && apiBase() !== '' ? apiBase() : undefined),
    () =>
      untrack(host.definitions)
        .filter((definition) => host.status(definition.id) === 'failed')
        .forEach((definition) => host.reload(definition.id)),
  )

  const routed = createMemo(() => {
    if (!servers) return

    const url = apiBase()

    if (url !== '') return entries().find((item) => item.entry.http?.url === url)

    return entries().find((item) => item.entry.state === 'ready' && item.entry.http) ?? entries()[0]
  })

  const bound = createMemo((): ServerBinding | undefined => {
    const current = routed()
    const http = current?.entry.state === 'ready' ? current.entry.http : undefined

    return http === undefined ? undefined : {apiBase: http.url, token: http.password}
  })

  return {
    ready: host.serversReady,
    entries,
    entry: (key: string) => entries().find((item) => item.key === key),
    routed,
    bound,
  }
}
