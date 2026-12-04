import {Outlet, createLazyFileRoute, linkOptions, useMatch, useRouter} from '@tanstack/solid-router'
import {Link} from '../lib/link.js'
import {useQuery} from '@conciv/client'
import {createRunClock, formatElapsed, createSessionTotals} from '@conciv/ui-kit-chat'
import {Show, createMemo, createSignal, type ComponentProps, type JSX} from 'solid-js'
import {useAnnounce, useAppData, useAppQueryClient, useLiveSessions, usePaneChat} from '../app/context.js'
import {PaneContext, makePendingAttachmentQueue, type PaneContextValue} from '../app/pane-context.js'
import {createPaneStatus} from '../app/pane-status.js'
import {StatusBar, type StatusBarView} from '../pane/status-bar.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'
import {useStartSession} from '../app/start-session.js'
import {createMountedSession} from '../runtime/plugin/mounted-session.js'
import {createPluginTabs, PluginRegion, PluginWindowBottom} from '../shell/plugin-surfaces.js'
import {SessionHeader} from '../shell/session-header.js'
import {NoticeSurface} from '../shell/notice-context.js'

const SLIDE_CLASS = {right: 'anim-tab-right', left: 'anim-tab-left', none: ''}

export const Route = createLazyFileRoute('/panel/_authed/$sessionId')({component: PanelSession})

function PanelSession(): JSX.Element {
  const params = Route.useParams()
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  const announce = useAnnounce()
  const router = useRouter()
  const navigate = Route.useNavigate()

  const chat = usePaneChat(() => params().sessionId)
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: params().sessionId}}))

  const chatShown = useMatch({from: '/panel/_authed/$sessionId/_chat', shouldThrow: false, select: () => true})
  const routedView = useMatch({
    from: '/panel/_authed/$sessionId/$view',
    shouldThrow: false,
    select: (match) => match.params.view,
  })
  const activeView = (): string | null => (chatShown() ? 'chat' : (routedView() ?? null))

  const tabIndex = (id: string) => statusBarViews().findIndex((view) => view.id === id)
  const [slideDir, setSlideDir] = createSignal<'left' | 'right' | null>(null)
  const slideClass = () => SLIDE_CLASS[slideDir() ?? 'none']

  const viewLink = (view: string) =>
    view === 'chat'
      ? linkOptions({to: '/panel/$sessionId', params: {sessionId: params().sessionId}, replace: true})
      : linkOptions({to: '/panel/$sessionId/$view', params: {sessionId: params().sessionId, view}, replace: true})
  const showView = (view: string) => void router.navigate(viewLink(view))
  const showChat = () => showView('chat')

  const switchView: ComponentProps<typeof StatusBar>['onSelectView'] = ({value: next}, change) => {
    const current = activeView()
    if (next === current) return
    setSlideDir(current === null ? null : tabIndex(next) > tabIndex(current) ? 'right' : 'left')
    const view = statusBarViews().find((candidate) => candidate.id === next)
    announce(view ? view.label : 'Chat')
    if (change.event?.type !== 'click') showView(next)
  }

  const mounted = createMountedSession({id: () => params().sessionId})
  const pluginTabs = createPluginTabs({
    view: activeView,
    chat: showChat,
    show: showView,
  })

  const startSession = useStartSession()
  const newSession = () =>
    startSession()
      .then(({sessionId}) => router.navigate({to: '/panel/$sessionId', params: {sessionId}}))
      .then(() => announce('Started a new session'))
      .catch(() => undefined)

  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessionId: () => params().sessionId,
    appData,
    queryClient,
    announce,
  })

  const {turns, status} = createPaneStatus({
    chat,
    ranBefore: () => (session.data?.lastRunAt ?? null) !== null,
  })
  const diff = createSessionTotals(turns)
  const clock = createRunClock(() => chat().runSource())
  const elapsedLabel = () => {
    const state = clock()
    return state.elapsedMs === null ? '--' : formatElapsed(state.elapsedMs)
  }
  const statusBarViews = createMemo<StatusBarView[]>(() => [
    {id: 'chat', label: 'Chat', icon: 'message-square'},
    ...pluginTabs.views(),
  ])

  const paneValue: PaneContextValue = {
    slideClass,
    resetSlide: () => setSlideDir(null),
    attachments: makePendingAttachmentQueue(),
    newSession: () => void newSession(),
    replaceSession: (sessionId) => navigate({to: '/panel/$sessionId', params: {sessionId}}),
    chat,
    refresh: coordinator.refresh,
    isRefreshing: coordinator.isRefreshing,
    status,
  }

  return (
    <PaneContext.Provider value={paneValue}>
      <SessionHeader />
      <NoticeSurface />
      <Show when={mounted.view()}>
        {(view) => <PluginRegion view={view} screen={mounted.screen} tabs={() => pluginTabs.tabs} />}
      </Show>
      <Outlet />
      <StatusBar
        status={status()}
        elapsedLabel={elapsedLabel()}
        diff={diff()}
        views={statusBarViews()}
        activeView={activeView()}
        onSelectView={switchView}
        viewTrigger={(view, trigger) => (
          <Link
            {...trigger()}
            {...viewLink(view)}
            preload="viewport"
            onKeyDown={(event) => {
              if (event.key !== ' ') return
              event.preventDefault()
              event.currentTarget.click()
            }}
          />
        )}
      />
      <PluginWindowBottom />
    </PaneContext.Provider>
  )
}
