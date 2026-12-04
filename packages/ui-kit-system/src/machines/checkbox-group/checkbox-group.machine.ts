import {createMachine} from '@zag-js/core'
import * as dom from './checkbox-group.dom.js'
import type {CheckboxGroupSchema} from './checkbox-group.types.js'

const inOrder = (value: readonly string[], all: readonly string[]) => [
  ...all.filter((each) => value.includes(each)),
  ...value.filter((each) => !all.includes(each)),
]

const machine = createMachine<CheckboxGroupSchema>({
  props({props}) {
    return {defaultValue: [], allValues: [], ...props}
  },
  initialState() {
    return 'ready'
  },
  context({prop, bindable}) {
    return {
      value: bindable<string[]>(() => ({
        defaultValue: prop('defaultValue') ?? [],
        value: prop('value'),
        isEqual: (next, previous) =>
          previous !== undefined &&
          next.length === previous.length &&
          next.every((each, index) => each === previous[index]),
        onChange(value) {
          prop('onValueChange')?.({value})
        },
      })),
    }
  },
  computed: {
    isDisabled: ({prop}) => !!prop('disabled'),
    isInteractive: ({prop}) => !prop('disabled') && !prop('readOnly'),
  },
  on: {
    'VALUE.SET': {guard: 'isEnabled', actions: ['setValue']},
    'CHILD.SET': {guard: 'isEnabled', actions: ['setChild']},
    'ALL.SET': {guard: 'isEnabled', actions: ['setAll']},
  },
  states: {
    ready: {},
  },
  implementations: {
    guards: {
      isEnabled: ({computed}) => !computed('isDisabled'),
    },
    actions: {
      setValue({context, event, prop}) {
        if (event.type === 'VALUE.SET') {
          context.set('value', inOrder(event.value, prop('allValues') ?? []))
        }
      },
      setChild({context, event, prop}) {
        if (event.type !== 'CHILD.SET') {
          return
        }
        const others = context.get('value').filter((each) => each !== event.value)
        context.set('value', inOrder(event.checked ? [...others, event.value] : others, prop('allValues') ?? []))
      },
      setAll({context, event, prop, scope}) {
        if (event.type !== 'ALL.SET') {
          return
        }
        const all = prop('allValues') ?? []
        const locked = (each: string) => dom.isCheckboxDisabled(scope, each)
        const current = context.get('value')
        const next = event.checked
          ? [...new Set([...current, ...all.filter((each) => !locked(each))])]
          : current.filter(locked)
        context.set('value', inOrder(next, all))
      },
    },
  },
})

export {machine}
