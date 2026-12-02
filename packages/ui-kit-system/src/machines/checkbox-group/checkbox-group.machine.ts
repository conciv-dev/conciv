import {createMachine} from '@zag-js/core'
import type {CheckboxGroupSchema} from './checkbox-group.types.js'

const machine = createMachine<CheckboxGroupSchema>({
  props({props}) {
    return {defaultValue: [], ...props}
  },
  initialState() {
    return 'ready'
  },
  context({prop, bindable}) {
    return {
      value: bindable(() => ({
        defaultValue: prop('defaultValue') ?? [],
        value: prop('value'),
        isEqual: (a, b) => a.length === b?.length && a.every((value, at) => value === b[at]),
        onChange(value) {
          prop('onValueChange')?.({value})
        },
      })),
    }
  },
  computed: {
    interactive: ({prop}) => !(prop('disabled') || prop('readOnly')),
    atMax: ({prop, context}) => {
      const max = prop('maxSelectedValues')
      return max != null && context.get('value').length >= max
    },
  },
  on: {
    'VALUE.SET': {actions: ['setValue']},
  },
  states: {
    ready: {},
  },
  implementations: {
    actions: {
      setValue({context, event}) {
        context.set('value', event.value)
      },
    },
  },
})

export {machine}
