import {Outlet, createLazyFileRoute, useMatch} from '@tanstack/solid-router'
import {Show, createMemo, createRenderEffect, on, type JSX} from 'solid-js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {Key} from '@solid-primitives/keyed'
import {useAnnounce} from '../app/context.js'
import {PaneContext} from '../app/pane-context.js'
import {createPaneSession} from '../app/pane-session.js'
import {StatusBar, StatusBarTab, type StatusBarView} from '../pane/status-bar.js'
import {Link} from '../lib/link.js'
import {viewLinkOptions} from '../lib/view-link.js'
import {createMountedSession} from '../runtime/plugin/mounted-session.js'
import {createPluginTabs, PluginRegion, PluginWindowBottom} from '../shell/plugin-surfaces.js'
import {SessionHeader} from '../shell/session-header.js'
import {NoticeSurface} from '../shell/notice-context.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId')({component: PanelSession})

function PanelSession(): JSX.Element {
  const params = Route.useParams()
  const navigate = Route.useNavigate()
  const announce = useAnnounce()
  const log = useLog()
  const loaded = Route.useLoaderData()
  createRenderEffect(
    on(
      () => loaded().unloaded,
      (cause) =>
        cause !== undefined &&
        log.error('the session row did not load before the panel', {
          action: 'sessions',
          sessionId: params().sessionId,
          cause,
        }),
    ),
  )

  const chatShown = useMatch({from: '/panel/_authed/$sessionId/_chat', shouldThrow: false, select: () => true})
  const routedView = useMatch({
    from: '/panel/_authed/$sessionId/$view',
    shouldThrow: false,
    select: (match) => match.params.view,
  })
  const settingsFrom = useMatch({
    from: '/panel/_authed/$sessionId/settings',
    shouldThrow: false,
    select: (match) => match.search.from,
  })
  const activeView = (): string | null => (chatShown() ? 'chat' : (routedView() ?? null))
  const listedFrom = (): string | undefined => {
    const from = settingsFrom()
    return statusBarViews().some((view) => view.id === from) ? from : undefined
  }
  const selectedView = (): string => activeView() ?? listedFrom() ?? 'chat'

  const viewLink = (view: string) => viewLinkOptions(params().sessionId, view)
  const openView = (view: string) => {
    announce(statusBarViews().find((entry) => entry.id === view)?.label ?? 'Chat')
    void navigate(viewLink(view))
  }

  const session = createPaneSession({sessionId: () => params().sessionId, activeView})
  const mounted = createMountedSession({id: () => params().sessionId})
  const pluginTabs = createPluginTabs({view: activeView, open: openView})

  const statusBarViews = createMemo<StatusBarView[]>(() => [
    {id: 'chat', label: 'Chat', icon: 'message-square'},
    ...pluginTabs.views(),
  ])

  return (
    <PaneContext.Provider value={session.pane}>
      <SessionHeader views={statusBarViews()} />
      <NoticeSurface />
      <Show when={mounted.view()}>
        {(view) => <PluginRegion view={view} screen={mounted.screen} tabs={() => pluginTabs.tabs} />}
      </Show>
      <Outlet />
      <StatusBar
        status={session.status()}
        elapsedLabel={session.elapsedLabel()}
        diff={session.diff()}
        activeView={selectedView()}
        onSelectView={openView}
      >
        <Key each={statusBarViews()} by="id">
          {(view, index) => (
            <StatusBarTab
              view={view()}
              index={index()}
              asChild={(trigger) => <Link {...trigger()} {...viewLink(view().id)} />}
            />
          )}
        </Key>
      </StatusBar>
      <PluginWindowBottom />
    </PaneContext.Provider>
  )
}
