import {Icon} from '@conciv/ui-kit-chat'
import {Empty} from '@conciv/ui-kit-system'
import {useWidgetAddress} from '../lib/navigate.js'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {useConnected, useEngine} from '../app/engine-provider.js'
import {createMemo, type JSX, Match, Show, Switch} from 'solid-js'
import {type AppIconName, createKeyed} from '@conciv/frontend-plugin-api'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'

export const Route = createLazyFileRoute('/panel/connect')({component: ConnectRoute})

function ServerNotice(props: {icon: AppIconName; title: string; description: string}): JSX.Element {
  return (
    <Empty.Root>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Icon name={props.icon} />
        </Empty.Media>
        <Empty.Title>{props.title}</Empty.Title>
        <Empty.Description>{props.description}</Empty.Description>
      </Empty.Header>
    </Empty.Root>
  )
}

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
          <ServerNotice
            icon="unplug"
            title="No conciv server"
            description="The widget has no engine to connect to. Start your project's dev server with conciv installed, then reload this page."
          />
        </Show>
      </Match>
      <Match when={spoken()}>{null}</Match>
      <Match when={entry()?.state === 'failed'}>
        <ServerNotice
          icon="triangle-alert"
          title="conciv server failed to start"
          description="The server reported a failure. Check the terminal where you started it, then reload this page."
        />
      </Match>
      <Match when={entry()?.state === 'incompatible'}>
        <ServerNotice
          icon="triangle-alert"
          title="conciv server is incompatible"
          description="This widget and the server speak different versions. Update conciv in your project, then reload this page."
        />
      </Match>
      <Match when={entry()?.state === 'stopped'}>
        <ServerNotice
          icon="unplug"
          title="conciv server is not running"
          description="The server is registered but stopped. Start it, then reload this page."
        />
      </Match>
      <Match when={starting()}>{(server) => <LoadingState title={`Starting ${server().name}`} />}</Match>
      <Match when={auth()}>{(server) => <LoadingState title={`Authorizing ${server().name}`} />}</Match>
    </Switch>
  )
}
