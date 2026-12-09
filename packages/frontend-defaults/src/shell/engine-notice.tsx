import {createEffect, onCleanup, type JSX} from 'solid-js'
import {isReachabilityError, type EngineConnection} from '@conciv/client'
import {useChildMatches, useRouteContext, useRouter} from '@tanstack/solid-router'
import lt from 'semver/functions/lt'
import valid from 'semver/functions/valid'
import {version as appVersion} from '../../package.json' with {type: 'json'}
import {useEngineReachability} from '../app/reachability.js'
import {useNotices} from './notice-context.js'

export const ENGINE_OUTDATED_MESSAGE = `This widget is version ${appVersion} but the conciv engine is older. Update your @conciv packages to ${appVersion}, then restart your dev server.`

const ENGINE_UNREACHABLE_KEY = 'engine-unreachable'
const ENGINE_UNREACHABLE_MESSAGE = 'conciv lost connection to the engine.'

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
