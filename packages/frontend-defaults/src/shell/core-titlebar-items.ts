import {createMemo, type Accessor} from 'solid-js'
import {getRouteApi, linkOptions, useParams, useRouteContext, useRouter, type LinkOptions} from '@tanstack/solid-router'
import {useQuery} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {useApiBase, useConnected, usePreferences} from '../app/context.js'
import {useEngineReachability} from '../app/reachability.js'
import {useSettingsReturnView} from '../lib/view-link.js'
import {lockedMessage} from './engine-lock-messages.js'
import {ENGINE_OUTDATED_MESSAGE, engineOlderThanWidget, engineVersionQueryOptions} from './engine-notice.js'
import {useEngine} from '../app/engine-provider.js'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

export const SESSION_UNAVAILABLE = 'Couldn’t load this session'

const OUTDATED: TitlebarItem = {
  id: 'engine-outdated',
  label: ENGINE_OUTDATED_MESSAGE,
  icon: 'triangle-alert',
  tone: 'danger',
}

function loginLink(sessionId: string, view: string | undefined): LinkOptions {
  if (view !== undefined) return linkOptions({to: '/panel/$sessionId/$view/login', params: {sessionId, view}})
  return linkOptions({to: '/panel/$sessionId/login', params: {sessionId}})
}

export function useCoreTitlebarItems(): Accessor<readonly TitlebarItem[]> {
  const preferences = usePreferences()
  const {utils} = useEngine()
  const router = useRouter()
  const reachability = useEngineReachability()
  const apiBase = useApiBase()
  const connected = useConnected()
  const sessionId = sessionRoute.useParams({select: (params) => params.sessionId})
  const view = useParams({strict: false, select: (params) => params.view})
  const login = useRouteContext({strict: false, select: (context) => context.login})
  const connection = useRouteContext({strict: false, select: (context) => context.connection})
  const returnView = useSettingsReturnView()
  const engineVersion = useQuery(() => engineVersionQueryOptions(apiBase(), connection()?.(), connected()))
  const session = useQuery(() => utils.sessions.get.queryOptions({input: {sessionId: sessionId()}}))

  const inspect: TitlebarItem = {
    id: 'inspect',
    label: widgetErrors.CONCIV_INSPECTABLE.message,
    icon: 'eye',
    tone: 'warning',
    run: () =>
      void router.navigate({
        to: '/panel/$sessionId/settings/advanced',
        params: {sessionId: sessionId()},
        search: {from: returnView()},
      }),
  }
  const inspectable = createMemo(() => preferences.stored().inspectable === true)
  const lockedLabel = createMemo(() => (login() === undefined ? null : lockedMessage(reachability.locked())))
  const locked = createMemo((): TitlebarItem | undefined => {
    const label = lockedLabel()
    if (label === null) return undefined
    return {
      id: 'engine-locked',
      label,
      icon: 'lock',
      tone: 'warning',
      description: 'Log in',
      run: () => void router.navigate(loginLink(sessionId(), view())),
    }
  })
  const outdated = createMemo(() => engineVersion.isSuccess && engineOlderThanWidget(engineVersion.data))
  const unavailable = createMemo((): TitlebarItem | undefined => {
    if (!session.isError) return undefined
    return {
      id: 'session-unavailable',
      label: SESSION_UNAVAILABLE,
      icon: 'triangle-alert',
      tone: 'danger',
      busy: session.isFetching,
      run: () => void session.refetch(),
    }
  })

  return createMemo(() =>
    [unavailable(), inspectable() ? inspect : undefined, locked(), outdated() ? OUTDATED : undefined].filter(
      (item) => item !== undefined,
    ),
  )
}
