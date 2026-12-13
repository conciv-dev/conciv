import type {EvlogError} from 'evlog'
import {createSimpleContext} from './simple-context.js'

function createSetupErrors(): {
  readonly report: (error: EvlogError) => void
  readonly collect: () => readonly EvlogError[]
} {
  const errors: EvlogError[] = []
  return {
    report: (error) => {
      errors.push(error)
    },
    collect: () => errors.splice(0),
  }
}

export const {use: useSetupErrors, provider: SetupErrorsProvider} = createSimpleContext({
  name: 'SetupErrors',
  init: () => createSetupErrors(),
})
