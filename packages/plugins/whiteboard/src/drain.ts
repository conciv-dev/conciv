export * as WhiteboardDrain from './drain.js'
import type {Log} from 'evlog'
import type {PendingRow} from './rows.js'
import {WhiteboardDrainMachine} from './drain-machine.js'
import {queuedDispatch, retrying} from './lifetime.js'

type PendingWork = {
  readonly claim: (row: PendingRow) => Promise<boolean>
  readonly perform: (row: PendingRow, signal: AbortSignal) => Promise<void>
  readonly remove: (row: PendingRow) => Promise<void>
}

export function makePendingDrain(work: PendingWork, options: {removeRetryMs: number; log: Log; signal: AbortSignal}) {
  const {log, signal} = options
  const rows = new Map<string, AbortController>()
  let state = WhiteboardDrainMachine.startDrain().state

  const runRow = (id: string, task: (rowSignal: AbortSignal) => Promise<void>): void => {
    rows.get(id)?.abort()
    const controller = new AbortController()
    rows.set(id, controller)
    void task(AbortSignal.any([signal, controller.signal])).finally(() => {
      if (rows.get(id) === controller) rows.delete(id)
    })
  }

  const run = ({type, attempt, row}: WhiteboardDrainMachine.DrainEffect): void => {
    const label = `pending ${row.kind} ${row.id}`
    if (type === 'claim')
      return runRow(row.id, async (rowSignal) => {
        const claimed = await work.claim(row).catch((error: unknown) => {
          if (!rowSignal.aborted)
            log.error({message: 'claiming a drained row failed', action: 'whiteboard', row: label, error})
          return false
        })
        if (!rowSignal.aborted) dispatch({type: 'claimed', id: row.id, attempt, claimed})
      })
    if (type === 'run')
      return runRow(row.id, async (rowSignal) => {
        await work.perform(row, rowSignal).catch((error: unknown) => {
          if (!rowSignal.aborted)
            log.error({message: 'running a drained row failed', action: 'whiteboard', row: label, error})
        })
        if (!rowSignal.aborted) dispatch({type: 'ran', id: row.id, attempt})
      })
    runRow(row.id, async (rowSignal) => {
      await retrying(() => work.remove(row), {
        baseMs: options.removeRetryMs,
        signal: rowSignal,
        failed: (error) =>
          log.warn({message: 'removing a drained row failed; retrying', action: 'whiteboard', row: label, error}),
      })
      if (!rowSignal.aborted) dispatch({type: 'removed', id: row.id, attempt})
    })
  }

  const dispatch = queuedDispatch<WhiteboardDrainMachine.DrainEvent>((event) => {
    const transition = WhiteboardDrainMachine.transitionDrain(state, event)
    state = transition.state
    transition.effects.forEach(run)
  })

  signal.addEventListener('abort', () => dispatch({type: 'disposed'}), {once: true})

  return {see: (seen: readonly PendingRow[]) => dispatch({type: 'seen', rows: seen})}
}
