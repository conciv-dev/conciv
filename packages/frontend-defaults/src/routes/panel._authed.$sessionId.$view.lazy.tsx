import {Navigate, Outlet, createLazyFileRoute} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {createMobileViews} from '../runtime/plugin/mobile'
import {PluginTabContent, usePanelKeyStatus} from '../shell/plugin-surfaces.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId/$view')({component: PanelView})

function PanelView(): JSX.Element {
  const params = Route.useParams()
  const mobile = createMobileViews()
  const status = usePanelKeyStatus(() => ({sessionId: params().sessionId, key: params().view}), mobile)

  return (
    <Show
      when={status() !== 'unlisted'}
      fallback={
        <Navigate
          to="/panel/$sessionId"
          params={{sessionId: params().sessionId}}
          replace
          ignoreBlocker
          state={SYSTEM_MOVE}
        />
      }
    >
      <PluginTabContent mobile={mobile} />
      <Outlet />
    </Show>
  )
}
