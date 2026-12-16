import {Navigate, Outlet, createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {PluginTabContent, usePanelKeyStatus} from '../shell/plugin-surfaces.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/$view')({component: PanelView})

function PanelView(): JSX.Element {
  const params = Route.useParams()
  const status = usePanelKeyStatus(() => ({sessionId: params().sessionId, key: params().view}))

  return (
    <Show
      when={status() !== 'unlisted'}
      fallback={
        <Navigate to="/panel/$sessionId" params={{sessionId: params().sessionId}} replace state={SYSTEM_MOVE} />
      }
    >
      <PluginTabContent />
      <Outlet />
    </Show>
  )
}
