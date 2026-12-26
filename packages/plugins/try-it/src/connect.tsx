import {
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  useContext,
  type Accessor,
  type JSX,
} from 'solid-js'
import {createTimer} from '@solid-primitives/timer'
import {EvlogError} from 'evlog'
import {isCancelledError, useQuery, useQueryClient} from '@conciv/client'
import {createKeyed, type BaseContext} from '@conciv/frontend-plugin-api'
import {tryItErrors} from './errors/errors.js'
import {TryItConnectMachine} from './connect-machine.js'
import {createLocalNetworkAccess, type LocalNetworkAccessState} from './local-network-access.js'
import type {TryItProbe} from './probe.js'

export type ConnectTimings = {readonly probeMs: number; readonly holdMs: number; readonly slowMs: number}

export type ConnectInput = {
  readonly timings: ConnectTimings
  readonly probe: TryItProbe
  readonly log: BaseContext['log']
}

export type TryItConnect = {
  readonly state: Accessor<TryItConnectMachine.ConnectState>
  readonly access: Accessor<LocalNetworkAccessState>
  readonly copied: () => void
}

type SweepRequest = Extract<TryItConnectMachine.ConnectEffect, {readonly type: 'sweep'}>

type SweepOutcome =
  | {readonly attempt: number; readonly base: string}
  | {readonly attempt: number; readonly failure: Error}

const PROBE_BACK_OFF_CAP = 5
const PROBE_KEY = ['@conciv/plugin-try-it', 'probe']

function probeSilent(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === tryItErrors.PROBE_SILENT.code
}

function retryWhileSilent(_failures: number, error: Error): boolean {
  return probeSilent(error)
}

function sweepEvent(outcome: SweepOutcome, log: BaseContext['log']): TryItConnectMachine.ConnectEvent | undefined {
  if ('base' in outcome) return {type: 'answered', attempt: outcome.attempt, base: outcome.base}
  if (isCancelledError(outcome.failure)) return undefined
  if (!probeSilent(outcome.failure))
    log.error({message: 'the try-it probe failed', action: 'try-it', attempt: outcome.attempt, error: outcome.failure})
  return {type: 'silent', attempt: outcome.attempt}
}

export function createConnect(input: ConnectInput): TryItConnect {
  const queryClient = useQueryClient()
  const [state, setState] = createSignal(TryItConnectMachine.initialConnect.state)
  const [requested, request] = createSignal<SweepRequest>()
  const [slowArmed, armSlow] = createSignal(false)
  const [holdArmed, armHold] = createSignal(false)

  const probe = useQuery(() => {
    const sweep = requested()

    return {
      queryKey: [...PROBE_KEY, sweep],
      queryFn: (context) => input.probe(context.signal),
      enabled: sweep !== undefined,
      networkMode: 'always',
      refetchOnWindowFocus: false,
      staleTime: 0,
      gcTime: 0,
      retry: sweep?.retry === true ? retryWhileSilent : false,
      retryDelay: (failures: number) =>
        Math.min(input.timings.probeMs * 2 ** failures, input.timings.probeMs * PROBE_BACK_OFF_CAP),
    }
  })

  const settled = createMemo<SweepOutcome | undefined>(() => {
    const sweep = requested()

    if (!sweep) return undefined
    if (probe.isError) return {attempt: sweep.attempt, failure: probe.error}
    if (!probe.isSuccess) return undefined
    const base = probe.data

    return base === undefined ? undefined : {attempt: sweep.attempt, base}
  })

  const perform = (effect: TryItConnectMachine.ConnectEffect): void => {
    if (effect.type === 'sweep') request(effect)
    else if (effect.type === 'startSlow') armSlow(true)
    else if (effect.type === 'stopSlow') armSlow(false)
    else armHold(true)
  }

  function dispatch(event: TryItConnectMachine.ConnectEvent): void {
    const next = TryItConnectMachine.transitionConnect(state(), event)

    setState(next.state)
    for (const effect of next.effects) perform(effect)
  }

  createKeyed(
    settled,
    (outcome) => {
      const event = sweepEvent(outcome, input.log)

      if (event) dispatch(event)
    },
    {equals: (previous, next) => previous.attempt === next.attempt},
  )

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
    queryClient.removeQueries({queryKey: PROBE_KEY})
  })

  const access = createLocalNetworkAccess(input.log)

  for (const effect of TryItConnectMachine.initialConnect.effects) perform(effect)

  return {state, access, copied: () => dispatch({type: 'copied'})}
}

const ConnectContext = createContext<TryItConnect>()

export function ConnectProvider(props: {connect: TryItConnect; children: JSX.Element}): JSX.Element {
  const connect = untrack(() => props.connect)

  return <ConnectContext.Provider value={connect}>{props.children}</ConnectContext.Provider>
}

export function useConnect(): TryItConnect {
  const connect = useContext(ConnectContext)

  if (!connect) throw tryItErrors.CONNECT_MISSING()
  return connect
}
