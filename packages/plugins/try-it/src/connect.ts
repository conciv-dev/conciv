import {createSignal} from 'solid-js'
import {delay} from 'es-toolkit'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {causeFrom, tryItErrors} from './errors/errors.js'
import {TryItConnectMachine} from './connect-machine.js'

type ConnectTimings = {readonly probeMs: number; readonly holdMs: number; readonly slowMs: number}

export type Probe = (signal: AbortSignal) => Promise<string>

type ConnectInput = {readonly timings: ConnectTimings; readonly probe: Probe; readonly signal: AbortSignal}

const PROBE_BACK_OFF_CAP = 5

function authedProbeUrl(base: string, token: string): URL {
  const url = new URL('/rpc/meta/harnesses', base)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url
}

async function probePort(token: string, port: number, signal: AbortSignal): Promise<string> {
  const base = `http://127.0.0.1:${port}`
  const response = await fetch(authedProbeUrl(base, token), {method: 'POST', signal}).catch((cause: unknown) => {
    throw tryItErrors.PROBE_FAILED({port, ...causeFrom(cause)})
  })
  if (!response.ok) throw tryItErrors.PROBE_FAILED({port, internal: {status: response.status}})
  return base
}

export function probeCore(token: string, ports: readonly number[], probeMs: number): Probe {
  return async (signal) => {
    const settled = new AbortController()
    const bounded = AbortSignal.any([signal, settled.signal, AbortSignal.timeout(probeMs)])
    try {
      return await Promise.any(ports.map((port) => probePort(token, port, bounded)))
    } catch {
      throw tryItErrors.PROBE_SILENT()
    } finally {
      settled.abort()
    }
  }
}

function silent(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === tryItErrors.PROBE_SILENT.code
}

async function probeSpaced(probe: Probe, probeMs: number, signal: AbortSignal): Promise<string> {
  for (let failures = 1; ; failures += 1) {
    try {
      return await probe(signal)
    } catch (error) {
      if (!silent(error) || signal.aborted) throw error
      await delay(Math.min(probeMs * 2 ** (failures - 1), probeMs * PROBE_BACK_OFF_CAP), {signal})
    }
  }
}

export function connect(input: ConnectInput) {
  const [state, setState] = createSignal(TryItConnectMachine.initialConnect.state)
  const timers: {slow?: ReturnType<typeof setTimeout>; hold?: ReturnType<typeof setTimeout>} = {}
  const queued: TryItConnectMachine.ConnectEvent[] = []
  let sweeper = new AbortController()
  let dispatching = false

  const sweep = async (attempt: number, retry: boolean, signal: AbortSignal) => {
    const base = await (retry ? probeSpaced(input.probe, input.timings.probeMs, signal) : input.probe(signal)).catch(
      () => undefined,
    )
    if (signal.aborted) return
    dispatch(base === undefined ? {type: 'silent', attempt} : {type: 'answered', attempt, base})
  }

  const perform = (effect: TryItConnectMachine.ConnectEffect) => {
    if (effect.type === 'sweep') {
      sweeper.abort()
      sweeper = new AbortController()
      void sweep(effect.attempt, effect.retry, AbortSignal.any([input.signal, sweeper.signal]))
      return
    }
    if (effect.type === 'startHold') {
      clearTimeout(timers.hold)
      timers.hold = setTimeout(() => dispatch({type: 'holdElapsed'}), input.timings.holdMs)
      return
    }
    clearTimeout(timers.slow)
    if (effect.type === 'startSlow')
      timers.slow = setTimeout(() => dispatch({type: 'slowElapsed'}), input.timings.slowMs)
  }

  const dispatch = (event: TryItConnectMachine.ConnectEvent): void => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) {
        const transition = TryItConnectMachine.transitionConnect(state(), next)
        setState(transition.state)
        transition.effects.forEach(perform)
      }
    } finally {
      dispatching = false
    }
  }

  input.signal.addEventListener(
    'abort',
    () => {
      dispatch({type: 'disposed'})
      clearTimeout(timers.slow)
      clearTimeout(timers.hold)
      sweeper.abort()
    },
    {once: true},
  )
  TryItConnectMachine.initialConnect.effects.forEach(perform)
  return {state, dispatch}
}
