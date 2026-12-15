import {Outlet, createLazyFileRoute, useMatch} from '@tanstack/solid-router'
import {Show, createMemo, type JSX} from 'solid-js'
import {Key} from '@solid-primitives/keyed'
import {useQuery} from '@conciv/client'
import {useRpc} from '../app/engine-provider.js'
import {PaneContext} from '../app/pane-context.js'
import {createPaneSession} from '../app/pane-session.js'
import {StatusBar, StatusBarTab, type StatusBarView} from '../pane/status-bar.js'
import {Link} from '../lib/link.js'
import {viewLinkOptions} from '../lib/view-link.js'
import {createMountedSession} from '../runtime/plugin/mounted-session.js'
import {createPluginTabs, PluginRegion, PluginWindowBottom} from '../shell/plugin-surfaces.js'
import {SessionHeader} from '../shell/session-header.js'
import {readSessionUnavailable} from '../shell/core-titlebar-items.js'
import {NoticeSurface, useAnnounce} from '../shell/notice-context.js'
import {TitleBar} from '../shell/title-bar/title-bar.js'

export const Route = createLazyFileRoute('/panel/_authed/$sessionId')({component: PanelSession})

function PanelSession(): JSX.Element {
  const params = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const announce = useAnnounce()
  const {utils} = useRpc()
  const newChat = () => search().new === params().sessionId
  const session = useQuery(() => ({
    ...utils.sessions.get.queryOptions({input: {sessionId: params().sessionId}}),
    enabled: !newChat(),
  }))
  const row = () => (session.isSuccess || session.isRefetchError ? session.data : undefined)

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

  const pane = createPaneSession({sessionId: () => params().sessionId, session: row, activeView})
  const mounted = createMountedSession({id: () => params().sessionId})
  const pluginTabs = createPluginTabs({view: activeView, open: openView})

  const statusBarViews = createMemo<StatusBarView[]>(() => [
    {id: 'chat', label: 'Chat', icon: 'message-square'},
    ...pluginTabs.views(),
  ])

  return (
    <PaneContext.Provider value={pane.pane}>
      <TitleBar.Root scroll={pane.pane.chatScroll()}>
        <SessionHeader
          views={statusBarViews()}
          session={row()}
          unavailable={session.isError && !newChat() ? readSessionUnavailable(session) : undefined}
        />
        <TitleBar.Content>
          <NoticeSurface />
          <Show when={mounted.view()}>
            {(view) => <PluginRegion view={view} screen={mounted.screen} tabs={() => pluginTabs.tabs} />}
          </Show>
          <Outlet />
        </TitleBar.Content>
      </TitleBar.Root>
      <StatusBar
        status={pane.status()}
        elapsedLabel={pane.elapsedLabel()}
        diff={pane.diff()}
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
