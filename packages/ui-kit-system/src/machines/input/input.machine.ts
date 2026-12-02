import {createMachine} from '@zag-js/core'
import {trackFormControl} from '@zag-js/dom-query'
import * as dom from './input.dom.js'
import type {InputSchema} from './input.types.js'

const machine = createMachine<InputSchema>({
  props({props}) {
    return {defaultValue: '', ...props}
  },
  initialState() {
    return 'ready'
  },
  context({prop, bindable}) {
    return {
      value: bindable(() => ({
        defaultValue: prop('defaultValue') ?? '',
        value: prop('value'),
        onChange(value) {
          prop('onValueChange')?.({value})
        },
      })),
      writing: bindable(() => ({defaultValue: false})),
    }
  },
  effects: ['trackFormControlState'],
  on: {
    ...dom.valueTransitions,
  },
  states: {
    ready: {},
  },
  implementations: {
    guards: {
      canWrite: ({event, scope}) => !dom.refusesValue(dom.getRootEl(scope), event.value),
    },
    effects: {
      trackFormControlState({context, scope, send}) {
        return trackFormControl(dom.getRootEl(scope), {
          onFieldsetDisabledChange() {},
          onFormReset() {
            send({type: 'RESET', value: context.initial('value')})
          },
        })
      },
    },
    actions: {
      writeElement({context, event, scope}) {
        const el = dom.getRootEl(scope)
        dom.writeControl({
          el,
          value: event.type === 'VALUE.SET' ? event.value : context.get('value'),
          writing: (writing) => context.set('writing', writing),
        })
        dom.syncControl(el, context.get('value'))
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
      syncElement({context, scope}) {
        dom.syncControl(dom.getRootEl(scope), context.get('value'))
      },
      revertElement({context, event, scope}) {
        if (event.type === 'TYPED') {
          dom.revertControl({el: dom.getRootEl(scope), previous: context.get('value'), composing: event.composing})
        }
      },
    },
  },
})

export {machine}
