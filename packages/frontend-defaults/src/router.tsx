import {createRouter} from '@tanstack/solid-router'
import {onCleanup, untrack} from 'solid-js'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {once, uniq} from 'es-toolkit'
import {z} from 'zod'
import {createKeyed, type IconName} from '@conciv/frontend-plugin-api'
import {useQueryClient, type QueryClient, type QueryUtils} from '@conciv/client'
import type {Log} from 'evlog'
import {MIN_DELAY} from '@conciv/types/min-delay'
import type {EngineClient} from '@conciv/client'
import {routeTree} from './routeTree.gen'
import {quickSearchSchema} from './lib/quick-search-schemas.js'
import type {ConcivSettings} from './data/settings.js'
import {useSettings} from './app/preferences-provider.js'
import {PendingPane} from './shell/pending.js'
import {useEngine, useRpc} from './app/engine-provider.js'
import {useLogin, type Login} from './app/login-provider.js'
import {useSessions, type Sessions} from './app/sessions-provider.js'
import {useDrafts, type Drafts} from './app/drafts-provider.js'
import {useHistory} from './app/history-provider.js'
import {RouteError} from './shell/route-error.js'
import {SessionNotFound} from './shell/session-not-found.js'
import {ownedInvalidate} from './lib/navigate.js'

const PaneParamsSchema = z.object({sessionId: z.string()})

export type ShellScreen = 'panel' | 'login' | 'closed' | 'quick' | 'pip'

export type PanelKeyStatus = 'listed' | 'unlisted' | 'pending'

type PanelKeyLookup = (input: {readonly sessionId: string; readonly key: string}) => PanelKeyStatus

type PluginPanels = {
  bind: (lookup: PanelKeyLookup) => () => void
  status: PanelKeyLookup
}

type ConcivApi = {
  readonly queryClient: QueryClient
  readonly rpc: {readonly client: EngineClient; readonly utils: QueryUtils}
  readonly sessions: Sessions
  readonly drafts: Drafts
  readonly log: Log
  readonly settings: ConcivSettings
  readonly login?: Login
  readonly pluginPanels: PluginPanels
}

export type ConcivRouterContext = {conciv: ConcivApi}

function createPluginPanels(): PluginPanels {
  const bound: {lookup?: PanelKeyLookup} = {}

  return {
    bind(lookup) {
      bound.lookup = lookup

      return () => {
        if (bound.lookup === lookup) bound.lookup = undefined
      }
    },
    status: (input) => bound.lookup?.(input) ?? 'pending',
  }
}

const neverRestoresScroll = (): boolean => false

export function createConcivRouter() {
  const log = useLog()

  const queryClient = useQueryClient()
  const sessions = useSessions()
  const drafts = useDrafts()
  const navigation = useHistory()
  const {engine} = useEngine()
  const {client: rpc, utils} = useRpc()
  const settings = useSettings()
  const pluginPanels = createPluginPanels()
  const hostRouter = typeof window === 'undefined' ? undefined : window.__TSR_ROUTER__
  const router = createRouter({
    routeTree,
    history: navigation.history,
    scrollRestoration: false,
    defaultPendingComponent: PendingPane,
    defaultPendingMs: MIN_DELAY.ms,
    defaultPendingMinMs: MIN_DELAY.minMs,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: SessionNotFound,
    context: {
      conciv: {
        queryClient,
        rpc: {client: rpc, utils},
        sessions,
        drafts,
        log,
        settings,
        login: useLogin(),
        pluginPanels,
      },
    },
  })
  router.update({...router.options, scrollRestoration: neverRestoresScroll})
  const invalidate = ownedInvalidate(router.invalidate, {log, action: 'router'})
  if (typeof window !== 'undefined') window.__TSR_ROUTER__ = hostRouter
  const shownSessions = (): string[] =>
    uniq(
      router.matchRoutes(router.parseLocation(router.history.location)).flatMap((match) => {
        const shown = match.routeId === '/quick' ? quickSearchSchema.parse(match.search).panes : []
        const opened = PaneParamsSchema.safeParse(match.params).data?.sessionId
        return opened === undefined ? shown : [opened, ...shown]
      }),
    )
  const closed = new AbortController()
  onCleanup(() => closed.abort())
  const sweepGoneDrafts = once(() => {
    void navigation.settled.then(() => (closed.signal.aborted ? undefined : drafts.forgetGoneDrafts(shownSessions())))
  })
  const trust = () => engine()?.connection.trust
  createKeyed(trust, (current) => {
    untrack(() => {
      if (current.isTrusted()) sweepGoneDrafts()
      if (current.status() === 'revoked') void drafts.forgetLocalDrafts()
    })
    onCleanup(
      current.subscribe((status, previous) => {
        if (status === 'revoked') void drafts.forgetLocalDrafts()
        if (status !== 'trusted' || previous === 'trusted') return
        void queryClient.invalidateQueries({predicate: (query) => query.state.status === 'error'})
        invalidate()
        sweepGoneDrafts()
      }),
    )
  })
  return router
}

declare module '@tanstack/solid-router' {
  interface Register {
    router: ReturnType<typeof createConcivRouter>
  }
  interface HistoryState {
    sessionMenuOpened?: true
    panelCloseKeepsFocus?: true
  }
  interface StaticDataRouteOption {
    settingsTab?: {label: string; icon: IconName; order: number; pinned?: true}
    shell?: ShellScreen
  }
}
