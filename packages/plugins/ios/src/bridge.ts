export * as IosBridge from './bridge.js'
import {createSignal, type Accessor} from 'solid-js'
import type {Log} from 'evlog'
import {z} from 'zod'
import type {Grab} from '@conciv/grab'
import {NativeToPageSchema, type GrabMode, type PageToNativeMessage} from './rpc.js'
import {IosBridgeMachine} from './bridge-machine.js'
import {iosErrors} from './errors/errors.js'

export type NativeClient = {
  readonly state: Accessor<IosBridgeMachine.NativeState>
  readonly receive: (raw: unknown) => void
  readonly pick: (mode: GrabMode) => Promise<Grab | null>
  readonly cancel: () => void
  readonly panelToggled: (toggle: IosBridgeMachine.PanelToggle) => void
}

type Settled = {readonly attempt: number; readonly settle: (outcome: IosBridgeMachine.PickOutcome | null) => void}

const READY_INTERVAL_MS = 300
const PICK_TIMEOUT_MS = 10_000

const GrabResultCallSchema = z.object({type: z.literal('grabResult'), requestId: z.string()})

function decodeCall(raw: unknown): IosBridgeMachine.NativeEvent {
  const parsed = NativeToPageSchema.safeParse(raw)
  if (parsed.success) return {type: 'native-parsed', message: parsed.data}
  const grabResult = GrabResultCallSchema.safeParse(raw)
  return {type: 'native-unparseable', grabRequestId: grabResult.success ? grabResult.data.requestId : undefined}
}

function settleOutcome(outcome: IosBridgeMachine.PickOutcome | null): Grab | null {
  if (outcome === null || outcome.type === 'cancelled') return null
  if (outcome.type === 'picked') return outcome.grab
  const internal = {requestId: outcome.requestId}
  if (outcome.failure === 'timed-out') throw iosErrors.PICK_TIMED_OUT({internal})
  if (outcome.failure === 'unparseable') throw iosErrors.PICK_UNPARSEABLE({internal})
  throw iosErrors.PICK_FAILED({internal})
}

export function makeNativeClient(options: {
  readonly post: (message: PageToNativeMessage) => void
  readonly publish: (signal: IosBridgeMachine.NativeSignal) => void
  readonly clientId: string
  readonly apiBase: string
  readonly log: Pick<Log, 'warn'>
  readonly signal: AbortSignal
}): NativeClient {
  let current = IosBridgeMachine.createNativeState(options)
  const [state, setState] = createSignal(current)
  const timers: {tick?: ReturnType<typeof setTimeout>; pick?: ReturnType<typeof setTimeout>} = {}
  const waiting = new Set<Settled>()
  const queued: IosBridgeMachine.NativeEvent[] = []
  let dispatching = false

  const tick = (): void => {
    dispatch({type: 'tick'})
    if (IosBridgeMachine.isAnnouncing(current)) timers.tick = setTimeout(tick, READY_INTERVAL_MS)
  }

  const settle = (attempt: number, outcome: IosBridgeMachine.PickOutcome): void => {
    for (const settled of waiting) if (settled.attempt === attempt) settled.settle(outcome)
  }

  const perform = (effect: IosBridgeMachine.NativeEffect): void => {
    if (effect.type === 'post') options.post(effect.message)
    else if (effect.type === 'schedule-tick') {
      clearTimeout(timers.tick)
      tick()
    } else if (effect.type === 'schedule-timeout') {
      clearTimeout(timers.pick)
      const attempt = effect.attempt
      timers.pick = setTimeout(() => dispatch({type: 'pick-timeout', attempt}), PICK_TIMEOUT_MS)
    } else if (effect.type === 'settle') settle(effect.attempt, effect.outcome)
    else if (effect.type === 'publish') options.publish(effect.signal)
    else options.log.warn({message: 'the iOS bridge warned', plugin: 'ios', part: 'bridge', detail: effect.message})
  }

  const dispatch = (event: IosBridgeMachine.NativeEvent): void => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) {
        const transition = IosBridgeMachine.transitionNative(current, next)
        current = setState(transition.state)
        transition.effects.forEach(perform)
      }
    } finally {
      dispatching = false
    }
  }

  const pick = async (mode: GrabMode): Promise<Grab | null> => {
    if (options.signal.aborted) return null
    dispatch({type: 'pick-requested', mode})
    const outcome = await new Promise<IosBridgeMachine.PickOutcome | null>((resolve) => {
      const settled: Settled = {
        attempt: current.attempts,
        settle: (value) => {
          waiting.delete(settled)
          resolve(value)
        },
      }
      waiting.add(settled)
    })
    return settleOutcome(outcome)
  }

  options.signal.addEventListener(
    'abort',
    () => {
      dispatch({type: 'disposed'})
      clearTimeout(timers.tick)
      clearTimeout(timers.pick)
      for (const settled of waiting) settled.settle(null)
    },
    {once: true},
  )
  dispatch({type: 'started'})

  return {
    state,
    receive: (raw) => dispatch(decodeCall(raw)),
    pick,
    cancel: () => dispatch({type: 'cancel-requested'}),
    panelToggled: (toggle) => dispatch({type: 'panel-toggled', toggle}),
  }
}
