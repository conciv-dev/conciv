import {batch, createSignal, untrack} from 'solid-js'

import {tryItErrors} from './errors/errors.js'
import {TryItConnectMachine} from './connect-machine.js'

type ConnectTimings = {readonly probeMs: number; readonly holdMs: number; readonly slowMs: number}
type ConnectInput = {readonly timings: ConnectTimings; readonly probe: (signal: AbortSignal) => Promise<string>}

const PROBE_BACK_OFF_CAP = 5

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, {once: true})
  })
}

export function connect({timings, probe}: ConnectInput) {
  const [state, setState] = createSignal(TryItConnectMachine.initialConnect.state)
  let slowHint: ReturnType<typeof setTimeout> | undefined
  let hold: ReturnType<typeof setTimeout> | undefined
  let sweeper: AbortController | undefined
  let generation = 0

  async function sweep({attempt, retry}: Extract<TryItConnectMachine.ConnectEffect, {type: 'sweep'}>) {
    sweeper?.abort()
    sweeper = new AbortController()
    const {signal} = sweeper
    const current = ++generation
    const isCurrent = () => !signal.aborted && current === generation
    for (let count = 0; isCurrent(); count++) {
      let base: string
      try {
        base = await probe(signal)
      } catch (error) {
        if (!isCurrent()) return
        if (!retry || !tryItErrors.PROBE_SILENT.is(error)) {
          dispatch({type: 'silent', attempt})
          return
        }
        await delay(timings.probeMs * Math.min(2 ** count, PROBE_BACK_OFF_CAP), signal)
        continue
      }
      if (isCurrent()) dispatch({type: 'answered', attempt, base})
      return
    }
  }

  function perform(effect: TryItConnectMachine.ConnectEffect) {
    switch (effect.type) {
      case 'sweep':
        return void sweep(effect)
      case 'startSlow':
        clearTimeout(slowHint)
        slowHint = setTimeout(() => dispatch({type: 'slowElapsed'}), timings.slowMs)
        return
      case 'stopSlow':
        return clearTimeout(slowHint)
      case 'startHold':
        clearTimeout(hold)
        hold = setTimeout(() => dispatch({type: 'holdElapsed'}), timings.holdMs)
        return
    }
    effect satisfies never
  }

  function dispatch(event: TryItConnectMachine.ConnectEvent) {
    const next = TryItConnectMachine.transitionConnect(untrack(state), event)
    batch(() => {
      setState(next.state)
      next.effects.forEach(perform)
    })
  }

  function dispose() {
    dispatch({type: 'disposed'})
    clearTimeout(slowHint)
    clearTimeout(hold)
    sweeper?.abort()
  }

  TryItConnectMachine.initialConnect.effects.forEach(perform)
  return {state, dispatch, dispose}
}
