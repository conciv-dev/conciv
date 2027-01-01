import {Icon} from '@conciv/ui-kit-chat'
import {Empty} from '@conciv/ui-kit-system'
import {useWidgetAddress} from '../lib/navigate.js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {useConnected, useEngine} from '../app/engine-provider.js'
import {createMemo, type JSX, Match, Show, Switch} from 'solid-js'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'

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

  const entry = createMemo(() => servers.routed()?.entry)
  const spoken = createMemo(() => {
    const current = entry()

    return current !== undefined && current.cover !== undefined && current.state !== 'ready'
  })
  const starting = createMemo(() => (entry()?.state === 'starting' ? entry() : undefined))
  const auth = createMemo(() => (entry()?.state === 'auth' ? entry() : undefined))

  return (
    <Switch fallback={<LoadingState title="Connecting to conciv" />}>
      <Match when={entry() === undefined}>
        <Show when={servers.ready()} fallback={<LoadingState title="Looking for a conciv server" />}>
          <Empty.Root>
            <Empty.Header>
              <Empty.Media variant="icon">
                <Icon name="unplug" />
              </Empty.Media>
              <Empty.Title>No conciv server</Empty.Title>
              <Empty.Description>
                The widget has no engine to connect to. Start your project's dev server with conciv installed, then
                reload this page.
              </Empty.Description>
            </Empty.Header>
          </Empty.Root>
        </Show>
      </Match>
      <Match when={spoken()}>{null}</Match>
      <Match when={entry()?.state === 'failed'}>
        <Empty.Root>
          <Empty.Header>
            <Empty.Media variant="icon">
              <Icon name="triangle-alert" />
            </Empty.Media>
            <Empty.Title>conciv server failed to start</Empty.Title>
            <Empty.Description>
              The server reported a failure. Check the terminal where you started it, then reload this page.
            </Empty.Description>
          </Empty.Header>
        </Empty.Root>
      </Match>
      <Match when={entry()?.state === 'incompatible'}>
        <Empty.Root>
          <Empty.Header>
            <Empty.Media variant="icon">
              <Icon name="triangle-alert" />
            </Empty.Media>
            <Empty.Title>conciv server is incompatible</Empty.Title>
            <Empty.Description>
              This widget and the server speak different versions. Update conciv in your project, then reload this page.
            </Empty.Description>
          </Empty.Header>
        </Empty.Root>
      </Match>
      <Match when={entry()?.state === 'stopped'}>
        <Empty.Root>
          <Empty.Header>
            <Empty.Media variant="icon">
              <Icon name="unplug" />
            </Empty.Media>
            <Empty.Title>conciv server is not running</Empty.Title>
            <Empty.Description>
              The server is registered but stopped. Start it, then reload this page.
            </Empty.Description>
          </Empty.Header>
        </Empty.Root>
      </Match>
      <Match when={starting()}>{(server) => <LoadingState title={`Starting ${server().name}`} />}</Match>
      <Match when={auth()}>{(server) => <LoadingState title={`Authorizing ${server().name}`} />}</Match>
    </Switch>
  )
}
