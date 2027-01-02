import {type JSX, Show} from 'solid-js'
import {useQuery} from '@conciv/client/solid'
import {createLazyFileRoute} from '@tanstack/solid-router'
import {useConnected, useRpc} from '../app/engine-provider.js'
import {ExtensionPlugins} from '../runtime/plugin/extension-plugins.js'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/plugins/')({component: InstalledPlugins})

function InstalledPlugins(): JSX.Element {
  const {utils} = useRpc()
  const connected = useConnected()
  const list = useQuery(() => ({...utils.plugin.list.queryOptions(), enabled: connected()}))
  return (
    <Show when={!list.isPending} fallback={<LoadingState title="Loading plugins" />}>
      <ExtensionPlugins plugins={list.data?.data ?? []} />
    </Show>
  )
}
