import {createMemo, type Accessor} from 'solid-js'
import {engineOnline, sustainedEngineOffline} from '@conciv/client'
import type {EngineConnectionTimings, TrustStatus} from '@conciv/client'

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

export function makeEngineReachability(
  status: Accessor<TrustStatus | undefined>,
  timings?: Partial<EngineConnectionTimings>,
): EngineReachability {
  const locked = createMemo(() => {
    const current = status()
    return current === undefined ? null : engineLock(current)
  })
  return {online: engineOnline(), sustainedOffline: sustainedEngineOffline(timings?.offlineGraceMs), locked}
}
