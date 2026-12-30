export * as WhiteboardDrain from './drain.js'
import {batch, createSignal, onCleanup, untrack} from 'solid-js'
import {delay, noop} from 'es-toolkit'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {PendingRow} from './rows.js'
import {WhiteboardDrainMachine} from './drain-machine.js'

const REMOVE_AGAIN_MS = 1_000

type PendingWork = {
  readonly claim: (row: PendingRow, signal: AbortSignal) => Promise<boolean>
  readonly perform: (row: PendingRow, signal: AbortSignal) => Promise<void>
  readonly remove: (row: PendingRow, signal: AbortSignal) => Promise<void>
}

export type PendingDrain = {readonly see: (rows: readonly PendingRow[]) => void}

export function createPendingDrain(work: PendingWork, input: {readonly log: BaseContext['log']}): PendingDrain {
  const start = WhiteboardDrainMachine.startDrain()
  const [state, setState] = createSignal(start.state)
  const jobs = new Map<string, AbortController>()

  const settle = (id: string, controller: AbortController, event: WhiteboardDrainMachine.DrainEvent): void => {
    if (jobs.get(id) === controller) jobs.delete(id)
    if (!controller.signal.aborted) dispatch(event)
  }

  const run = ({type, attempt, row}: WhiteboardDrainMachine.DrainEffect): void => {
    const label = `pending ${row.kind} ${row.id}`

    if (type === 'givenUp')
      return input.log.error({
        message: 'a drained row would not be removed, so it is left behind',
        action: 'whiteboard',
        row: label,
        tries: WhiteboardDrainMachine.REMOVE_TRIES,
      })

    jobs.get(row.id)?.abort()
    const controller = new AbortController()
    jobs.set(row.id, controller)

    if (type === 'removeLater')
      return void delay(REMOVE_AGAIN_MS, {signal: controller.signal}).then(
        () => settle(row.id, controller, {type: 'removeAgain', id: row.id, attempt}),
        noop,
      )
    if (type === 'claim')
      return void work.claim(row, controller.signal).then(
        (claimed) => settle(row.id, controller, {type: 'claimed', id: row.id, attempt, claimed}),
        (error: unknown) => {
          if (!controller.signal.aborted)
            input.log.error({message: 'claiming a drained row failed', action: 'whiteboard', row: label, error})
          settle(row.id, controller, {type: 'claimed', id: row.id, attempt, claimed: false})
        },
      )
    if (type === 'run')
      return void work.perform(row, controller.signal).then(
        () => settle(row.id, controller, {type: 'ran', id: row.id, attempt}),
        (error: unknown) => {
          if (!controller.signal.aborted)
            input.log.error({message: 'running a drained row failed', action: 'whiteboard', row: label, error})
          settle(row.id, controller, {type: 'ran', id: row.id, attempt})
        },
      )
    void work.remove(row, controller.signal).then(
      () => settle(row.id, controller, {type: 'removed', id: row.id, attempt}),
      (error: unknown) => {
        if (!controller.signal.aborted)
          input.log.warn({message: 'removing a drained row failed', action: 'whiteboard', row: label, error})
        settle(row.id, controller, {type: 'removeFailed', id: row.id, attempt})
      },
    )
  }

  const dispatch = (event: WhiteboardDrainMachine.DrainEvent): void => {
    const previous = untrack(state)
    const next = WhiteboardDrainMachine.transitionDrain(previous, event)

    batch(() => {
      if (next.state !== previous) setState(next.state)
      for (const effect of next.effects) run(effect)
    })
  }

  onCleanup(() => {
    dispatch({type: 'disposed'})
    jobs.forEach((controller) => controller.abort())
    jobs.clear()
  })

  return {see: (rows: readonly PendingRow[]) => dispatch({type: 'seen', rows})}
}
