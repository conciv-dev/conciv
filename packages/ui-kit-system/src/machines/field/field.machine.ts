import {createMachine} from '@zag-js/core'
import type {FieldSchema} from './field.types.js'

const machine = createMachine<FieldSchema>({
  props({props}) {
    return {errors: [], ...props}
  },
  initialState() {
    return 'ready'
  },
  states: {
    ready: {},
  },
})

export {machine}
