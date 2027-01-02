import {widgetErrors} from '@conciv/errors'
import {useQuery} from '@conciv/client/solid'
import {useLogin} from '../app/login-provider.js'
import {type Accessor, createMemo} from 'solid-js'
import {lockedMessage} from './engine-lock-messages.js'
import {useSettingsReturnView} from '../lib/view-link.js'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {usePreferences} from '../app/preferences-provider.js'
import {useConnected, useEngine, useEngineReachability} from '../app/engine-provider.js'
import {getRouteApi, linkOptions, type LinkOptions, useParams, useRouter} from '@tanstack/solid-router'
import {ENGINE_OUTDATED_MESSAGE, engineOlderThanWidget, engineVersionQueryOptions} from './engine-notice.js'

const sessionRoute = getRouteApi('/panel/_authed/$sessionId')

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
  const {engine} = useEngine()
  const router = useRouter()
  const reachability = useEngineReachability()
  const connected = useConnected()
  const sessionId = sessionRoute.useParams({select: (params) => params.sessionId})
  const view = useParams({strict: false, select: (params) => params.view})
  const login = useLogin()
  const returnView = useSettingsReturnView()
  const engineVersion = useQuery(() =>
    engineVersionQueryOptions(engine()?.apiBase ?? '', engine()?.connection, connected()),
  )

  const inspect: TitlebarItem = {
    id: 'inspect',
    label: widgetErrors.CONCIV_INSPECTABLE.message,
    icon: 'eye',
    tone: 'warning',
    run: () =>
      router.navigate({
        to: '/panel/$sessionId/settings/advanced',
        params: {sessionId: sessionId()},
        search: {from: returnView()},
      }),
  }
  const inspectable = createMemo(() => preferences.read('inspectable'))
  const lockedLabel = createMemo(() => (login === undefined ? null : lockedMessage(reachability.locked())))
  const locked = createMemo((): TitlebarItem | undefined => {
    const label = lockedLabel()
    if (label === null) return undefined
    return {
      id: 'engine-locked',
      label,
      icon: 'lock',
      tone: 'warning',
      description: 'Log in',
      run: () => router.navigate(loginLink(sessionId(), view())),
    }
  })
  const outdated = createMemo(() => engineVersion.isSuccess && engineOlderThanWidget(engineVersion.data))
  return createMemo(() =>
    [inspectable() ? inspect : undefined, locked(), outdated() ? OUTDATED : undefined].filter(
      (item) => item !== undefined,
    ),
  )
}
