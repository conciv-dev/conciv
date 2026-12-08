import {log} from '@internal/log'
import type {ChangeSource} from '../agent/modality.js'

type ActionDetails = {source: ChangeSource}

function runAction(
  action: (details: ActionDetails) => unknown,
  source: ChangeSource,
  handlers: {
    pending: (pending: boolean) => void
    done: () => void
    failed: (error: unknown) => void
  },
) {
  const failed = (error: unknown) => {
    log.warn("an action failed. The error is in its part's `error` state.", {cause: error})
    handlers.failed(error)
  }
  const outcome: {result: unknown} = {result: undefined}
  try {
    outcome.result = action({source})
  } catch (error) {
    return failed(error)
  }
  if (!(outcome.result instanceof Promise)) {
    return handlers.done()
  }
  handlers.pending(true)
  outcome.result.then(
    () => {
      handlers.pending(false)
      handlers.done()
    },
    (error: unknown) => {
      handlers.pending(false)
      failed(error)
    },
  )
}

export {runAction}
