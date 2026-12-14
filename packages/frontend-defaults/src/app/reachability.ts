import {createContext, createMemo, from, useContext, type Accessor} from 'solid-js'
import {engineOnline, sustainedEngineOffline} from '@conciv/client'
import type {EngineConnection, EngineConnectionTimings, TrustStatus} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'

export type EngineLock = 'logged-out' | 'revoked' | null

export function engineLock(status: TrustStatus): EngineLock {
  if (status === 'revoked') return 'revoked'
  if (status === 'untrusted') return 'logged-out'
  return null
}

export type EngineReachability = {
  online: Accessor<boolean>
  sustainedOffline: Accessor<boolean>
  locked: Accessor<EngineLock>
}

export const EngineReachabilityContext = createContext<EngineReachability>()

export function makeEngineReachability(
  connection: Accessor<EngineConnection | undefined>,
  timings?: Partial<EngineConnectionTimings>,
): EngineReachability {
  const status = createMemo(() => {
    const current = connection()
    return current === undefined
      ? undefined
      : from<TrustStatus>((set) => current.trust.subscribe((next) => set(next)), current.trust.status())
  })
  const locked = createMemo(() => {
    const read = status()
    return read === undefined ? null : engineLock(read())
  })
  return {online: engineOnline(), sustainedOffline: sustainedEngineOffline(timings?.offlineGraceMs), locked}
}

export function useEngineReachability(): EngineReachability {
  const value = useContext(EngineReachabilityContext)
  if (!value)
    throw widgetErrors.OUTSIDE_PROVIDER({hook: 'useEngineReachability', provider: 'EngineReachabilityContext.Provider'})
  return value
}
