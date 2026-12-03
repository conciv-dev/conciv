import {Effect} from 'effect'
import * as FlightMachine from './devtools-flight-machine.js'
import {BUTTONS} from './devtools-detection.js'

const HIDE: Record<FlightMachine.Devtool, readonly string[]> = {
  router: [BUTTONS.router],
  query: [BUTTONS.query, `.tsqd-open-btn-container:has(> ${BUTTONS.query})`],
  unified: [BUTTONS.unified],
}

function hideRule(state: FlightMachine.State): string {
  const hidden = FlightMachine.DEVTOOLS.filter((id) => FlightMachine.isHiding(state.buttons[id]))
  return hidden
    .flatMap((id) => HIDE[id])
    .map((selector) => `${selector}{display:none !important}`)
    .join('')
}

export function mountHideStyle() {
  return Effect.acquireRelease(
    Effect.sync(() => {
      const element = document.createElement('style')
      element.dataset.conciv = 'tanstack-devtools-hidden'
      document.head.append(element)
      return element
    }),
    (element) => Effect.sync(() => element.remove()),
  ).pipe(
    Effect.map((element) => (state: FlightMachine.State) => {
      element.textContent = hideRule(state)
    }),
  )
}
