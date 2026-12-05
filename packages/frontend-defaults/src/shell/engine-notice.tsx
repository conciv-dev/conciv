import {Show, createEffect, onCleanup, onMount, type JSX} from 'solid-js'
import {isReachabilityError, useQuery, type EngineConnection} from '@conciv/client'
import {
  linkOptions,
  useChildMatches,
  useParams,
  useRouteContext,
  useRouter,
  type LinkOptions,
} from '@tanstack/solid-router'
import lt from 'semver/functions/lt'
import valid from 'semver/functions/valid'
import {version as appVersion} from '../../package.json' with {type: 'json'}
import {useApiBase, useAppData, useConnected} from '../app/context.js'
import {useEngineReachability} from '../app/reachability.js'
import {useNotices} from './notice-context.js'
import {StandingNotice, type NoticeLinkAction} from './notices.js'
import {usePanelComposerFocus} from '../app/panel-focus.js'
import {lockedMessage} from './engine-lock-messages.js'

const ENGINE_STALE_MESSAGE =
  'Engine is running outdated code: the server code on disk is newer than the running engine. Restart the dev server.'

const ENGINE_OUTDATED_MESSAGE = `This widget is version ${appVersion} but the conciv engine is older. Update your @conciv packages to ${appVersion}, then restart your dev server.`

const ENGINE_UNREACHABLE_KEY = 'engine-unreachable'
const ENGINE_UNREACHABLE_MESSAGE = 'conciv lost connection to the engine.'

export function EngineStaleNotice(): JSX.Element {
  const appData = useAppData()
  const connected = useConnected()
  const notices = useNotices()
  const engine = useQuery(() => ({
    ...appData.utils.meta.engine.queryOptions(),
    enabled: connected(),
    refetchOnReconnect: 'always',
  }))
  const standing = {fingerprint: null as string | null}
  const clear = (): void => {
    if (standing.fingerprint === null) return
    notices.remove(standing.fingerprint)
    standing.fingerprint = null
  }
  onCleanup(clear)
  createEffect(() => {
    const reading = engine.data
    if (reading === undefined) return
    if (!reading.stale) {
      clear()
      return
    }
    if (standing.fingerprint === reading.fingerprint) return
    clear()
    standing.fingerprint = reading.fingerprint
    notices.notify(ENGINE_STALE_MESSAGE, {key: reading.fingerprint, tone: 'danger', persist: true})
  })
  return null
}

export function EngineOutdatedNotice(): JSX.Element {
  const apiBase = useApiBase()
  const connection = useRouteContext({strict: false, select: (context) => context.connection})
  const connected = useConnected()
  const engineVersion = useQuery(() => engineVersionQueryOptions(apiBase(), connection()?.(), connected()))
  const outdated = (): boolean => engineVersion.isSuccess && engineOlderThanWidget(engineVersion.data)
  return (
    <Show when={outdated()}>
      <StandingNotice message={ENGINE_OUTDATED_MESSAGE} />
    </Show>
  )
}

export function engineVersionQueryOptions(
  apiBase: string,
  connection: EngineConnection | undefined,
  connected: boolean,
) {
  return {
    queryKey: ['conciv', 'engine-version', apiBase],
    enabled: connected && connection !== undefined,
    queryFn: () => connection?.version() ?? Promise.resolve(null),
  }
}

export function engineOlderThanWidget(version: string | null): boolean {
  const engine = version === null ? null : valid(version)
  return engine === null || lt(engine, appVersion)
}

export function EngineUnreachableNotice(): JSX.Element {
  const reachability = useEngineReachability()
  const notices = useNotices()
  const connection = useRouteContext({strict: false, select: (context) => context.connection})
  const router = useRouter()
  const login = useRouteContext({strict: false, select: (context) => context.login})
  const errorScreenShowsUnreachable = useChildMatches({
    select: (matches) => matches.some((match) => match.status === 'error' && isReachabilityError(match.error)),
  })
  const retry = async (): Promise<void> => {
    connection()?.()?.reset()
    await login()?.requestTrust()
    await router.invalidate()
  }
  onCleanup(() => notices.remove(ENGINE_UNREACHABLE_KEY))
  createEffect(() => {
    if (!reachability.sustainedOffline() || errorScreenShowsUnreachable()) {
      notices.remove(ENGINE_UNREACHABLE_KEY)
      return
    }
    notices.notify(ENGINE_UNREACHABLE_MESSAGE, {
      key: ENGINE_UNREACHABLE_KEY,
      tone: 'danger',
      persist: true,
      action: {label: 'Retry', run: () => void retry()},
    })
  })
  return null
}

export function EngineLockedNotice(): JSX.Element {
  const login = useRouteContext({strict: false, select: (context) => context.login})
  const reachability = useEngineReachability()
  return (
    <Show when={login() !== undefined && reachability.locked() !== null}>
      <LockedNotice message={lockedMessage(reachability.locked()) ?? ''} />
    </Show>
  )
}

function LockedNotice(props: {message: string}): JSX.Element {
  const composerFocus = usePanelComposerFocus()
  const params = useParams({strict: false})
  let loggingIn = false
  const loginLink = (sessionId: string, view: string | undefined): LinkOptions => {
    if (view !== undefined)
      return linkOptions({to: '/panel/$sessionId/$view/login', params: {sessionId, view}, replace: true})
    return linkOptions({to: '/panel/$sessionId/login', params: {sessionId}, replace: true})
  }
  const logIn = (): NoticeLinkAction | undefined => {
    const {sessionId, view} = params()
    if (sessionId === undefined) return undefined
    return {
      label: 'Log in',
      link: loginLink(sessionId, view),
      onClick: () => {
        loggingIn = true
      },
    }
  }
  const composerHeldFocus = composerFocus?.handle()?.focused() === true
  let logInElement: HTMLElement | undefined
  onMount(() => {
    if (composerHeldFocus) logInElement?.focus({focusVisible: true})
  })
  onCleanup(() => {
    if (loggingIn) composerFocus?.handle()?.focus()
  })
  return (
    <StandingNotice
      message={props.message}
      linkAction={logIn()}
      actionRef={(element) => {
        logInElement = element
      }}
    />
  )
}
