import {type Accessor, createMemo} from 'solid-js'
import type {EngineConnectionTimings, TrustStatus} from '@conciv/client'
import {engineOnline, sustainedEngineOffline} from '@conciv/client/solid'

export type EngineLock = 'logged-out' | 'revoked' | null

export function engineLock(status: TrustStatus | undefined): EngineLock {
  if (status === 'revoked') return 'revoked'
  if (status === 'untrusted') return 'logged-out'
  return null
}

export type EngineReachability = {
  online: Accessor<boolean>
  sustainedOffline: Accessor<boolean>
  locked: Accessor<EngineLock>
}

export function createEngineReachability(
  status: Accessor<TrustStatus | undefined>,
  timings?: Partial<EngineConnectionTimings>,
): EngineReachability {
  const locked = createMemo(() => engineLock(status()))
  return {online: engineOnline(), sustainedOffline: sustainedEngineOffline(timings?.offlineGraceMs), locked}
}
