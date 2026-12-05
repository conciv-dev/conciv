import {createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {useQuery} from '@conciv/client'
import {useAppData, useConnected} from '../app/context.js'
import {ExtensionPlugins} from '../runtime/plugin/extension-plugins.js'
import {LoadingState} from '@internal/frontend-app-api/plugin/plugin-loader'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/settings/plugins/')({component: InstalledPlugins})

function InstalledPlugins(): JSX.Element {
  const appData = useAppData()
  const connected = useConnected()
  const list = useQuery(() => ({...appData.utils.plugin.list.queryOptions(), enabled: connected()}))
  return (
    <Show when={!list.isPending} fallback={<LoadingState title="Loading plugins" />}>
      <ExtensionPlugins plugins={list.data?.data ?? []} />
    </Show>
  )
}
