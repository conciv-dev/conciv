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
  const outcome: {result: unknown} = {result: undefined}
  try {
    outcome.result = action({source})
  } catch (error) {
    return handlers.failed(error)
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
      handlers.failed(error)
    },
  )
}

export {runAction}
