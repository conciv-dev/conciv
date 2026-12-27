import {onCleanup} from 'solid-js'
import {createEventListener} from '@solid-primitives/event-listener'
import {makeTimer} from '@solid-primitives/timer'
import {makeMachineDriver} from './browser-driver.js'
import {RecorderVisibilityPauseMachine} from './visibility-pause-machine.js'

export function runVisibilityPause(options: {readonly pause: () => void; readonly resume: () => void}): void {
  let clearWait: (() => void) | undefined

  const driver = makeMachineDriver({
    initial: RecorderVisibilityPauseMachine.initialVisibilityPause,
    transition: RecorderVisibilityPauseMachine.transitionVisibilityPause,
    run: (command: RecorderVisibilityPauseMachine.VisibilityPauseEffect) => {
      if (command.type === 'wait') {
        clearWait?.()
        clearWait = makeTimer(
          () => driver.dispatch({type: 'hide.elapsed', attempt: command.attempt}),
          RecorderVisibilityPauseMachine.HIDDEN_PAUSE_MS,
          setTimeout,
        )
        return
      }
      if (command.type === 'cancel-wait') return clearWait?.()
      if (command.type === 'pause') return options.pause()
      options.resume()
    },
  })

  createEventListener(document, 'visibilitychange', () =>
    driver.dispatch(document.visibilityState === 'hidden' ? {type: 'hidden'} : {type: 'shown'}),
  )
  onCleanup(() => driver.dispatch({type: 'disposed'}))
}
