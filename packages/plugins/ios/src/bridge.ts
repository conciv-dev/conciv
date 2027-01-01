import {z} from 'zod'
import {batch} from 'solid-js'
import type {Grab} from '@conciv/grab'
import {iosErrors} from './errors/errors.js'
import {IosBridgeMachine} from './bridge-machine.js'
import {type GrabMode, NativeToPageSchema, type PageToNativeMessage} from './rpc.js'

type NativeOptions = {
  clientId: string
  post: (message: PageToNativeMessage) => void
  onState: (state: IosBridgeMachine.NativeState) => void
  onSignal: (signal: IosBridgeMachine.NativeSignal) => void
  warn: (detail: unknown) => void
}

type PickRequest = {resolve: (outcome: IosBridgeMachine.PickOutcome) => void; reject: (cause: unknown) => void}
type Step = {event: IosBridgeMachine.NativeEvent; request?: PickRequest}

const READY_INTERVAL = 300
const PICK_TIMEOUT = 10_000

const GrabResultCallSchema = z.object({type: z.literal('grabResult'), requestId: z.string()})

function decodeCall(raw: unknown): IosBridgeMachine.NativeEvent {
  const parsed = NativeToPageSchema.safeParse(raw)
  if (parsed.success) return {type: 'native-parsed', message: parsed.data}
  const grabResult = GrabResultCallSchema.safeParse(raw)
  return {type: 'native-unparseable', grabRequestId: grabResult.success ? grabResult.data.requestId : undefined}
}

function settleOutcome(outcome: IosBridgeMachine.PickOutcome): Grab | null {
  if (outcome.type === 'picked') return outcome.grab
  if (outcome.type === 'cancelled') return null
  const internal = {requestId: outcome.requestId}
  if (outcome.failure === 'timed-out') throw iosErrors.PICK_TIMED_OUT({internal})
  if (outcome.failure === 'unparseable') throw iosErrors.PICK_UNPARSEABLE({internal})
  throw iosErrors.PICK_FAILED({internal})
}

export function makeNativeClient(options: NativeOptions) {
  let state = IosBridgeMachine.createNativeState(options)
  const queue: Step[] = []
  let ticker: ReturnType<typeof setInterval> | undefined
  let pending: {attempt: number; request: PickRequest; timer: ReturnType<typeof setTimeout>} | undefined

  async function isolate(run: () => void | Promise<void>, request?: PickRequest) {
    try {
      await run()
    } catch (cause) {
      request?.reject(cause)
      options.warn(cause)
    }
  }

  function perform(effect: IosBridgeMachine.NativeEffect, request?: PickRequest) {
    if (effect.type === 'post') return options.post(effect.message)
    if (effect.type === 'publish') return options.onSignal(effect.signal)
    if (effect.type === 'log') return options.warn(effect.message)
    if (effect.type === 'schedule-tick') {
      const tick = () => dispatch({type: 'tick'})
      ticker = setInterval(tick, READY_INTERVAL)
      return tick()
    }
    const {attempt} = effect
    if (effect.type === 'schedule-timeout') {
      if (!request) return
      const timer = setTimeout(() => dispatch({type: 'pick-timeout', attempt}), PICK_TIMEOUT)
      pending = {attempt, request, timer}
      return
    }
    if (pending?.attempt !== attempt) return
    clearTimeout(pending.timer)
    pending.request.resolve(effect.outcome)
    pending = undefined
  }

  function step({event, request}: Step) {
    if (state.link.status === 'disposed') {
      request?.resolve({type: 'cancelled'})
      return
    }
    const next = IosBridgeMachine.transitionNative(state, event)
    batch(() => {
      const changed = state !== next.state
      state = next.state
      if (changed) void isolate(() => options.onState(state))
      for (const effect of next.effects) void isolate(() => perform(effect, request))
      if (ticker !== undefined && !IosBridgeMachine.isAnnouncing(state)) {
        clearInterval(ticker)
        ticker = undefined
      }
    })
  }

  function dispatch(event: IosBridgeMachine.NativeEvent, request?: PickRequest) {
    if (queue.push({event, request}) > 1) return
    for (const item of queue) void isolate(() => step(item), item.request)
    queue.length = 0
  }

  return {
    start: () => dispatch({type: 'started'}),
    receive: (raw: unknown) => dispatch(decodeCall(raw)),
    pick: (mode: GrabMode) =>
      new Promise<IosBridgeMachine.PickOutcome>((resolve, reject) => {
        dispatch({type: 'pick-requested', mode}, {resolve, reject})
      }).then(settleOutcome),
    cancel: () => dispatch({type: 'cancel-requested'}),
    panelToggled: (toggle: IosBridgeMachine.PanelToggle) => dispatch({type: 'panel-toggled', toggle}),
    dispose: () => dispatch({type: 'disposed'}),
  }
}
