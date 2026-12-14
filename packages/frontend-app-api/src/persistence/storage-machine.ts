const EVICTION_RETRY_BASE_MS = 5_000

const EVICTION_RETRY_MAX_MS = 60_000

type LocalStorageState = {
  readonly eviction:
    | {readonly status: 'ready'}
    | {readonly status: 'cooldown'; readonly failures: number; readonly retryAt: number}
  readonly noticed: boolean
}

export type LocalStorageEvent =
  | {readonly type: 'write.failed'}
  | {readonly type: 'eviction.succeeded'}
  | {readonly type: 'eviction.failed'; readonly now: number}

export const INITIAL_LOCAL_STORAGE_STATE: LocalStorageState = Object.freeze({
  eviction: Object.freeze({status: 'ready'}),
  noticed: false,
})

export function transitionLocalStorage(state: LocalStorageState, event: LocalStorageEvent): LocalStorageState {
  if (event.type === 'eviction.succeeded') {
    return state.eviction.status === 'ready' ? state : {...state, eviction: INITIAL_LOCAL_STORAGE_STATE.eviction}
  }

  if (event.type === 'write.failed') return state.noticed ? state : {...state, noticed: true}

  const failures = (state.eviction.status === 'cooldown' ? state.eviction.failures : 0) + 1

  return {eviction: {status: 'cooldown', failures, retryAt: event.now + evictionBackoff(failures)}, noticed: true}
}

export function canEvict(state: LocalStorageState, now: number) {
  return state.eviction.status === 'ready' || now >= state.eviction.retryAt
}

function evictionBackoff(failures: number) {
  return Math.min(EVICTION_RETRY_MAX_MS, EVICTION_RETRY_BASE_MS * 2 ** Math.min(failures - 1, 4))
}
