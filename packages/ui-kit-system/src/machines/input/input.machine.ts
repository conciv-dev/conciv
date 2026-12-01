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
    'VALUE.SET': {guard: 'canWrite', actions: ['writeElement', 'setValue', 'syncElement']},
    TYPED: {actions: ['setValue', 'revertElement']},
    RESET: {actions: ['setValue', 'syncElement']},
  },
  states: {
    ready: {},
  },
  implementations: {
    guards: {
      canWrite: ({event, scope}) => !(dom.getRootEl(scope)?.type === 'file' && event.value !== ''),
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
        if (!el || el.value === event.value) {
          return
        }
        context.set('writing', true)
        dom.writeValue(el, event.value)
        context.set('writing', false)
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
      syncElement({context, scope}) {
        const el = dom.getRootEl(scope)
        const value = context.get('value')
        if (el && el.value !== value) {
          el.value = value
        }
      },
      revertElement({context, event, scope}) {
        const el = dom.getRootEl(scope)
        const previous = context.get('value')
        if (!el || event.type !== 'TYPED' || event.composing || el.value === previous) {
          return
        }
        const next = el.value
        const {selectionStart} = el
        el.value = previous
        if (selectionStart !== null) {
          const caret = Math.max(0, selectionStart - (next.length - previous.length))
          el.setSelectionRange(caret, caret)
        }
      },
    },
  },
})

export {machine}
