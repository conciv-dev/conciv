import {createSignal, onCleanup, type Accessor} from 'solid-js'
import {createTimer} from '@solid-primitives/timer'
import {EvlogError} from 'evlog'
import {isCancelledError, type QueryClient} from '@conciv/client'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {tryItErrors} from './errors/errors.js'
import {TryItConnectMachine} from './connect-machine.js'
import type {TryItProbe} from './probe.js'

export type ConnectTimings = {readonly probeMs: number; readonly holdMs: number; readonly slowMs: number}

export type ConnectInput = {
  readonly timings: ConnectTimings
  readonly probe: TryItProbe
  readonly queryClient: QueryClient
  readonly log: BaseContext['log']
}

export type Connection = {
  readonly state: Accessor<TryItConnectMachine.ConnectState>
  readonly dispatch: (event: TryItConnectMachine.ConnectEvent) => void
}

const PROBE_BACK_OFF_CAP = 5
const PROBE_KEY = ['@conciv/plugin-try-it', 'probe']

function silentProbe(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === tryItErrors.PROBE_SILENT.code
}

function retryWhileSilent(retry: boolean) {
  return retry && ((_failures: number, error: Error) => silentProbe(error))
}

export function connect(input: ConnectInput): Connection {
  const [state, setState] = createSignal(TryItConnectMachine.initialConnect.state)
  const [slowArmed, armSlow] = createSignal(false)
  const [holdArmed, armHold] = createSignal(false)

  const backOff = (failures: number) =>
    Math.min(input.timings.probeMs * 2 ** failures, input.timings.probeMs * PROBE_BACK_OFF_CAP)

  const readSweepOutcome = async (
    attempt: number,
    retry: boolean,
  ): Promise<TryItConnectMachine.ConnectEvent | undefined> => {
    try {
      const base = await input.queryClient.fetchQuery({
        queryKey: [...PROBE_KEY, attempt],
        queryFn: ({signal}: {signal: AbortSignal}) => input.probe(signal),
        networkMode: 'always',
        staleTime: 0,
        gcTime: 0,
        retry: retryWhileSilent(retry),
        retryDelay: backOff,
      })

      return {type: 'answered', attempt, base}
    } catch (error) {
      if (isCancelledError(error)) return undefined
      if (!silentProbe(error)) input.log.error({message: 'the try-it probe failed', action: 'try-it', attempt, error})
      return {type: 'silent', attempt}
    }
  }

  const sweep = async (attempt: number, retry: boolean) => {
    const outcome = await readSweepOutcome(attempt, retry)

    if (outcome) dispatch(outcome)
  }

  const perform = (effect: TryItConnectMachine.ConnectEffect): void => {
    if (effect.type === 'sweep') void sweep(effect.attempt, effect.retry)
    else if (effect.type === 'startSlow') armSlow(true)
    else if (effect.type === 'stopSlow') armSlow(false)
    else armHold(true)
  }

  function dispatch(event: TryItConnectMachine.ConnectEvent): void {
    const next = TryItConnectMachine.transitionConnect(state(), event)

    setState(next.state)
    for (const effect of next.effects) perform(effect)
  }

  createTimer(
    () => dispatch({type: 'slowElapsed'}),
    () => slowArmed() && input.timings.slowMs,
    setTimeout,
  )
  createTimer(
    () => dispatch({type: 'holdElapsed'}),
    () => holdArmed() && input.timings.holdMs,
    setTimeout,
  )

  onCleanup(() => {
    dispatch({type: 'disposed'})
    input.queryClient.removeQueries({queryKey: PROBE_KEY})
  })

  for (const effect of TryItConnectMachine.initialConnect.effects) perform(effect)
  return {state, dispatch}
}
