import {createLazyFileRoute, useRouter} from '@tanstack/solid-router'
import {Match, Switch, type JSX} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import {useEngine} from '../app/engine-provider.js'
import {useWarmSession} from '../app/sessions-provider.js'
import {Icon} from '@conciv/ui-kit-chat'
import {Empty} from '@conciv/ui-kit-system'
import {ErrorScreen} from '../shell/error-screen.js'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'
import {classifyRpcError} from '../shell/rpc-error-message.js'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'

const BIND_FAILED_MESSAGE = "conciv couldn't connect to that workspace. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong connecting to that workspace. Try again.'

export const Route = createLazyFileRoute('/panel/connect')({component: ConnectRoute})

function ConnectRoute(): JSX.Element {
  const router = useRouter()
  const {engine, servers: serversMode, bind} = useEngine()
  const warm = useWarmSession()
  const servers = usePluginServers()

  createKeyed(
    servers.bound,
    (server) => {
      if (serversMode && engine()?.apiBase !== server.apiBase) bind(server.apiBase, server.token)
    },
    {equals: (previous, next) => previous.apiBase === next.apiBase && previous.token === next.token},
  )

  createKeyed(
    warm.sessionId,
    (sessionId) =>
      void router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: {open: true}, replace: true}),
  )

  const classification = () => classifyRpcError(warm.error(), BIND_FAILED_MESSAGE, GENERIC_ERROR_MESSAGE)

  const retry = (): void => {
    if (classification().transportFailure) engine()?.connection.reset()
    warm.retry()
  }

  return (
    <Switch fallback={<LoadingState title="Connecting to conciv" />}>
      <Match when={warm.error()}>
        <ErrorScreen message={classification().message} detail={classification().fix} onRetry={retry} />
      </Match>
      <Match when={servers.ready() && servers.routed() === undefined}>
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
      </Match>
    </Switch>
  )
}
