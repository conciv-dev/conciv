import {Outlet, createLazyFileRoute, useMatch} from '@tanstack/solid-router'
import {Show, createMemo, type JSX} from 'solid-js'
import {Key} from '@solid-primitives/keyed'
import type {ReaderScroll} from '@conciv/ui-kit-chat'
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
import {TitleBar} from '../shell/title-bar/title-bar.js'

const FRAME = 'flex-1 min-h-0'
const CONTENT = 'flex flex-col min-w-0'
const IDLE_READER: ReaderScroll = {travel: 0, direction: null, scrolling: false}

export const Route = createLazyFileRoute('/panel/_authed/$sessionId')({component: PanelSession})

function PanelSession(): JSX.Element {
  const params = Route.useParams()
  const navigate = Route.useNavigate()
  const announce = useAnnounce()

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

  const thread = () => session.pane.chatThread()
  const reader = () => thread()?.readerScroll() ?? IDLE_READER
  const atEnd = () => thread()?.isAtBottom() ?? true
  const folds = () => chatShown() === true && thread() !== undefined
  const foldKey = () => `${params().sessionId}:${activeView() ?? 'settings'}`

  const statusBarViews = createMemo<StatusBarView[]>(() => [
    {id: 'chat', label: 'Chat', icon: 'message-square'},
    ...pluginTabs.views(),
  ])

  return (
    <PaneContext.Provider value={session.pane}>
      <TitleBar.Root class={FRAME} reader={reader()} atEnd={atEnd()} enabled={folds()} resetKey={foldKey()}>
        <SessionHeader views={statusBarViews()} />
        <TitleBar.Content class={CONTENT}>
          <NoticeSurface />
          <Show when={mounted.view()}>
            {(view) => <PluginRegion view={view} screen={mounted.screen} tabs={() => pluginTabs.tabs} />}
          </Show>
          <Outlet />
        </TitleBar.Content>
      </TitleBar.Root>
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
