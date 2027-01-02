import lt from 'semver/functions/lt'
import valid from 'semver/functions/valid'
import {useNotices} from './notice-context.js'
import {useLogin} from '../app/login-provider.js'
import type {EngineConnection} from '@conciv/client'
import {createEffect, type JSX, onCleanup} from 'solid-js'
import {useChildMatches, useRouter} from '@tanstack/solid-router'
import {isReachabilityError, queryOptions} from '@conciv/client/solid'
import {useEngine, useEngineReachability} from '../app/engine-provider.js'
import {version as appVersion} from '../../package.json' with {type: 'json'}

export const ENGINE_OUTDATED_MESSAGE = `This widget is version ${appVersion} but the conciv engine is older. Update your @conciv packages to ${appVersion}, then restart your dev server.`

const ENGINE_UNREACHABLE_KEY = 'engine-unreachable'
const ENGINE_UNREACHABLE_MESSAGE = 'conciv lost connection to the engine.'

export function engineVersionQueryOptions(
  apiBase: string,
  connection: EngineConnection | undefined,
  connected: boolean,
) {
  return queryOptions({
    queryKey: ['conciv', 'engine-version', apiBase],
    enabled: connected && connection !== undefined,
    queryFn: () => connection?.version() ?? Promise.resolve(null),
  })
}

export function engineOlderThanWidget(version: string | null): boolean {
  const engine = version === null ? null : valid(version)
  return engine === null || lt(engine, appVersion)
}

export function EngineUnreachableNotice(): JSX.Element {
  const reachability = useEngineReachability()
  const notices = useNotices()
  const {engine} = useEngine()
  const router = useRouter()
  const login = useLogin()
  const errorScreenShowsUnreachable = useChildMatches({
    select: (matches) => matches.some((match) => match.status === 'error' && isReachabilityError(match.error)),
  })
  const retry = async (): Promise<void> => {
    engine()?.connection.reset()
    await login?.requestTrust()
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
