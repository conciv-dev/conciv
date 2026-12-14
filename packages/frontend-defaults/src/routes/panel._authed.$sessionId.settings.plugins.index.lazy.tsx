import {createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {useQuery} from '@conciv/client'
import {ExtensionPlugins} from '../runtime/plugin/extension-plugins.js'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'
import {useEngine} from '../app/engine-provider.js'
import {useConnected} from '../app/login-provider.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/plugins/')({component: InstalledPlugins})

function InstalledPlugins(): JSX.Element {
  const {utils} = useEngine()
  const connected = useConnected()
  const list = useQuery(() => ({...utils.plugin.list.queryOptions(), enabled: connected()}))
  return (
    <Show when={!list.isPending} fallback={<LoadingState title="Loading plugins" />}>
      <ExtensionPlugins plugins={list.data?.data ?? []} />
    </Show>
  )
}
