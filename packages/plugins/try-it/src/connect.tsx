import {EvlogError} from 'evlog'
import type {TryItProbe} from './probe.js'
import {tryItErrors} from './errors/errors.js'
import {TryItConnectMachine} from './connect-machine.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {isCancelledError, usePlugin, useQueryClient} from '@conciv/frontend-plugin-api'
import {createLocalNetworkAccess, type LocalNetworkAccessState} from './local-network-access.js'
import {type Accessor, createContext, createSignal, type JSX, onCleanup, untrack, useContext} from 'solid-js'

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

const PROBE_BACK_OFF_CAP = 5

function probeSilent(error: unknown): boolean {
  return EvlogError.isEvlogError(error) && error.code === tryItErrors.PROBE_SILENT.code
}

function retryWhileSilent(_failures: number, error: Error): boolean {
  return probeSilent(error)
}

function probeQuery(request: SweepRequest, input: ConnectInput & Pick<BaseContext, 'query'>) {
  return input.query('probe', {
    input: request.attempt,
    queryFn: (context) => input.probe(context.signal),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: request.retry ? retryWhileSilent : false,
    retryDelay: (failures: number) =>
      Math.min(input.timings.probeMs * 2 ** failures, input.timings.probeMs * PROBE_BACK_OFF_CAP),
  })
}

export function createConnect(input: ConnectInput): TryItConnect {
  const queryClient = useQueryClient()
  const {query} = usePlugin()
  const [state, setState] = createSignal(TryItConnectMachine.initialConnect.state)
  let slowTimer: ReturnType<typeof setTimeout> | undefined
  let holdTimer: ReturnType<typeof setTimeout> | undefined

  const dispatch = (event: TryItConnectMachine.ConnectEvent): void => {
    const previous = untrack(state)
    const next = TryItConnectMachine.transitionConnect(previous, event)

    if (next.state !== previous) setState(next.state)
    for (const effect of next.effects) run(effect)
  }

  const sweep = (request: SweepRequest): void => {
    void queryClient.fetchQuery(probeQuery(request, {...input, query})).then(
      (base) => dispatch({type: 'answered', attempt: request.attempt, base}),
      (error: unknown) => {
        if (isCancelledError(error)) return
        if (!probeSilent(error))
          input.log.error({message: 'the try-it probe failed', action: 'try-it', attempt: request.attempt, error})
        dispatch({type: 'silent', attempt: request.attempt})
      },
    )
  }

  const run = (effect: TryItConnectMachine.ConnectEffect): void => {
    if (effect.type === 'startSlow') {
      clearTimeout(slowTimer)
      slowTimer = setTimeout(() => dispatch({type: 'slowElapsed'}), input.timings.slowMs)

      return
    }

    if (effect.type === 'stopSlow') return clearTimeout(slowTimer)

    if (effect.type === 'startHold') {
      clearTimeout(holdTimer)
      holdTimer = setTimeout(() => dispatch({type: 'holdElapsed'}), input.timings.holdMs)

      return
    }

    sweep(effect)
  }

  onCleanup(() => {
    dispatch({type: 'disposed'})
    clearTimeout(slowTimer)
    clearTimeout(holdTimer)
    queryClient.removeQueries({queryKey: query.key('probe')})
  })

  const access = createLocalNetworkAccess(input.log)

  for (const effect of TryItConnectMachine.initialConnect.effects) run(effect)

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
