import type {EvlogError} from 'evlog'
import {createSimpleContext} from '@conciv/frontend-plugin-api'

function createSetupErrors(): {
  readonly report: (error: EvlogError) => void
  readonly shipTo: (ship: (error: EvlogError) => void) => void
} {
  const held: {errors: EvlogError[]; ship: ((error: EvlogError) => void) | undefined} = {errors: [], ship: undefined}
  return {
    report: (error) => {
      if (held.ship === undefined) held.errors.push(error)
      else held.ship(error)
    },
    shipTo: (ship) => {
      held.ship = ship
      held.errors.splice(0).forEach(ship)
    },
  }
}

export const {use: useSetupErrors, provider: SetupErrorsProvider} = createSimpleContext({
  name: 'SetupErrors',
  init: () => createSetupErrors(),
})
