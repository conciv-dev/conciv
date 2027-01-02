export type EngineConnectionTimings = {
  readonly reconnectMinDelayMs: number
  readonly reconnectMaxDelayMs: number
  readonly reconnectDelayGrowth: number
  readonly openTimeoutMs: number
  readonly callDeadlineMs: number
  readonly connectionLossRetryDelayMs: number
  readonly engineErrorRetryMaxDelayMs: number
  readonly authTimeoutMs: number
  readonly offlineGraceMs: number
  readonly idleTimeoutMs: number
}

export const defaultEngineConnectionTimings: EngineConnectionTimings = {
  reconnectMinDelayMs: 250,
  reconnectMaxDelayMs: 2000,
  reconnectDelayGrowth: 1.3,
  openTimeoutMs: 5_000,
  callDeadlineMs: 3000,
  connectionLossRetryDelayMs: 250,
  engineErrorRetryMaxDelayMs: 10_000,
  authTimeoutMs: 3000,
  offlineGraceMs: 1000,
  idleTimeoutMs: 45_000,
}

export const REVOKED_SOCKET_CLOSE_CODE = 1008
export const GOING_AWAY_SOCKET_CLOSE_CODE = 1001
export const NORMAL_SOCKET_CLOSE_CODE = 1000
export const ABNORMAL_SOCKET_CLOSE_CODE = 1006

export const MIN_UPTIME_MS = 1000

export function reconnectDelay(retries: number, timings: EngineConnectionTimings): number {
  if (retries <= 0) return 0
  return Math.min(
    timings.reconnectMaxDelayMs,
    timings.reconnectMinDelayMs * timings.reconnectDelayGrowth ** (retries - 1),
  )
}

export function callRetryDelayMs(engineError: boolean, attempt: number, timings: EngineConnectionTimings): number {
  if (!engineError) return timings.connectionLossRetryDelayMs
  return Math.min(timings.connectionLossRetryDelayMs * 2 ** (attempt - 1), timings.engineErrorRetryMaxDelayMs)
}
