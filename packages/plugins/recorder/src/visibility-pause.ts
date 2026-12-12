import {createDriver} from './driver.js'
import {RecorderVisibilityPauseMachine} from './visibility-pause-machine.js'

export function runVisibilityPause(options: {
  readonly pause: () => void
  readonly resume: () => void
  readonly signal: AbortSignal
}): void {
  let waiting: ReturnType<typeof setTimeout> | undefined
  const driver = createDriver({
    initial: RecorderVisibilityPauseMachine.initialVisibilityPause,
    transition: RecorderVisibilityPauseMachine.transitionVisibilityPause,
    run: (command: RecorderVisibilityPauseMachine.VisibilityPauseEffect) => {
      if (command.type === 'wait') {
        clearTimeout(waiting)
        waiting = setTimeout(
          () => driver.dispatch({type: 'hide.elapsed', attempt: command.attempt}),
          RecorderVisibilityPauseMachine.HIDDEN_PAUSE_MS,
        )
      } else if (command.type === 'cancel-wait') clearTimeout(waiting)
      else if (command.type === 'pause') options.pause()
      else options.resume()
    },
  })
  document.addEventListener(
    'visibilitychange',
    () => driver.dispatch(document.visibilityState === 'hidden' ? {type: 'hidden'} : {type: 'shown'}),
    {signal: options.signal},
  )
  options.signal.addEventListener('abort', () => driver.dispatch({type: 'disposed'}), {once: true})
}
