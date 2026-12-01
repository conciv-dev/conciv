import type {Agent} from './agent.js'
import type {GuardedAct} from './guard.js'
import {
  createHistoryState,
  idOf,
  selectValueAt,
  transitionHistory,
  type HistoryEffect,
  type HistoryEntry,
  type HistoryEvent,
} from './history-machine.js'
import {observe} from './observe.js'
import {sameValue} from './support.js'

type HistoryOptions = {
  within?: Element | (() => Element | null | undefined)
  keys?: string[]
  coalesce?: boolean
}

const round = (value: unknown): unknown =>
  typeof value === 'number'
    ? Math.round(value * 100) / 100
    : value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, round(inner)]))
      : value

const same = (a: unknown, b: unknown, changedInPlace: WeakSet<readonly unknown[]>) =>
  sameValue(a, b, changedInPlace) || JSON.stringify(a) === JSON.stringify(b)

const show = (value: unknown) =>
  Array.isArray(value)
    ? value.join(', ') || 'none'
    : typeof value === 'object' && value
      ? JSON.stringify(round(value)).replace(/"/g, '')
      : String(round(value))

function describeEntry(entry: HistoryEntry) {
  return `${entry.source === 'agent' ? 'Agent' : 'You'} set ${entry.label} to ${show(entry.value)}`
}

function createHistory({agent, guarded: act, ...options}: {agent: Agent; guarded?: GuardedAct} & HistoryOptions) {
  if (!act) {
    throw new Error('createHistory requires an agent with the original act method returned by createAgent.')
  }
  const {registry} = agent
  const {setterOf} = registry.read()
  const keys = options.keys ?? ['value', 'checked', 'pressed']
  const owner = {state: createHistoryState(), turn: Promise.resolve<unknown>(undefined)}
  const listeners = new Set<() => void>()

  function dispatch(event: HistoryEvent) {
    const {state, effects} = transitionHistory(owner.state, event)
    owner.state = state
    effects.forEach(run)
  }

  function run(effect: HistoryEffect) {
    if (effect.type === 'emit') {
      listeners.forEach((listener) => listener())
    }
  }

  const current = ({ref, key}: {ref: string; key: string}) =>
    registry.read().entries.get(ref)?.instance.deref()?.get()[key]

  const stop = observe({
    registry,
    listener: (observed) =>
      dispatch({
        type: 'heard',
        observed,
        keys,
        coalesce: options.coalesce !== false,
        redacted: !!registry.read().entries.get(observed.ref)?.secret,
      }),
    within: options.within,
    live: options.coalesce === false,
  })

  const restore = async (steps: {ref: string; key: string; value: unknown}[]) => {
    dispatch({type: 'restoreStarted', ids: steps.map(idOf)})
    const stopGuard = observe({
      registry,
      listener: (change) => {
        if (change.source !== 'agent') {
          dispatch({type: 'restoreLeft', id: idOf(change)})
        }
      },
      within: options.within,
      live: true,
    })
    const redacted = new Set(owner.state.entries.filter((entry) => entry.redacted).map(idOf))
    const restoring = (step: {ref: string; key: string}) => owner.state.restoring.has(idOf(step))
    const failed: typeof steps = []
    try {
      for (const step of steps) {
        const done =
          step.value !== undefined &&
          !redacted.has(idOf(step)) &&
          restoring(step) &&
          (await act([{ref: step.ref, action: setterOf(step.key), args: [step.value]}], () => restoring(step))).ok &&
          same(current(step), step.value, registry.read().changedInPlace)
        if (!done) {
          failed.push(step)
        }
      }
    } finally {
      stopGuard()
      dispatch({type: 'restoreEnded'})
    }
    return failed
  }

  const inTurn = <T>(next: () => Promise<T>) => {
    const running = owner.turn.then(next)
    owner.turn = running.catch(() => undefined)
    return running
  }

  return {
    entries: (): readonly HistoryEntry[] => owner.state.entries,
    position: () => owner.state.position,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    seek: (to: number) =>
      inTurn(async () => {
        const {entries, position: from} = owner.state
        const target = Math.max(0, Math.min(entries.length, to))
        if (target === from) {
          return []
        }
        const touched = new Map<string, {ref: string; key: string}>()
        for (const entry of entries.slice(Math.min(target, from), Math.max(target, from))) {
          touched.set(idOf(entry), {ref: entry.ref, key: entry.key})
        }
        dispatch({type: 'moved', position: target})
        const failed = await restore(
          [...touched].map(([id, step]) => ({...step, value: selectValueAt(owner.state, target, id)})),
        )
        if (failed.length === touched.size && owner.state.entries === entries) {
          dispatch({type: 'moved', position: from})
        }
        return failed
      }),
    undoSource: (source: string) =>
      inTurn(async () => {
        const undone = new Set<HistoryEntry>()
        const values = new Map<string, unknown>()
        const steps = new Map<string, {ref: string; key: string}>()
        owner.state.entries.slice(0, owner.state.position).forEach((entry) => {
          const id = idOf(entry)
          if (!values.has(id)) {
            values.set(id, entry.previous)
          }
          if (entry.reverted) {
            return
          }
          if (entry.source === source) {
            undone.add(entry)
            steps.set(id, {ref: entry.ref, key: entry.key})
          } else {
            values.set(id, entry.value)
          }
        })
        if (!steps.size) {
          return []
        }
        const failed = await restore([...steps].map(([id, step]) => ({...step, value: values.get(id)})))
        dispatch({type: 'reverted', undone, stayed: new Set(failed.map(idOf))})
        return failed
      }),
    clear() {
      dispatch({type: 'cleared'})
    },
    destroy() {
      stop()
      listeners.clear()
    },
  }
}

export {createHistory, describeEntry, type HistoryEntry, type HistoryOptions}
