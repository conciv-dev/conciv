import {createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {useConnected, useEngine} from '../app/engine-provider.js'
import {Icon} from '@conciv/ui-kit-chat'
import {Empty} from '@conciv/ui-kit-system'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {useWidgetAddress} from '../lib/navigate.js'

export const Route = createLazyFileRoute('/panel/connect')({component: ConnectRoute})

function ConnectRoute(): JSX.Element {
  const {navigate} = useWidgetAddress('connect')
  const {engine, servers: serversMode, bind} = useEngine()
  const connected = useConnected()
  const servers = usePluginServers()

  createKeyed(
    servers.bound,
    (server) => {
      if (serversMode && engine()?.apiBase !== server.apiBase) bind(server.apiBase, server.token)
    },
    {equals: (previous, next) => previous.apiBase === next.apiBase && previous.token === next.token},
  )

  createKeyed(connected, () => navigate({to: '/panel', search: {open: true}, replace: true}))

  return (
    <Show
      when={servers.ready() && servers.routed() === undefined}
      fallback={<LoadingState title="Connecting to conciv" />}
    >
      <Empty.Root>
        <Empty.Header>
          <Empty.Media variant="icon">
            <Icon name="unplug" />
          </Empty.Media>
          <Empty.Title>No conciv server</Empty.Title>
          <Empty.Description>
            The widget has no engine to connect to. Start your project's dev server with conciv installed, then reload
            this page.
          </Empty.Description>
        </Empty.Header>
      </Empty.Root>
    </Show>
  )
}
