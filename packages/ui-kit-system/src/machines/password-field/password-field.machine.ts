import {createMachine} from '@zag-js/core'
import {trackFormControl} from '@zag-js/dom-query'
import {refusesValue, revertControl, syncControl, valueTransitions, writeControl} from '../input/input.dom.js'
import * as dom from './password-field.dom.js'
import type {PasswordFieldSchema} from './password-field.types.js'

const machine = createMachine<PasswordFieldSchema>({
  props({props}) {
    return {defaultValue: '', defaultVisible: false, autoComplete: 'current-password', ...props}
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
      visible: bindable(() => ({
        defaultValue: prop('defaultVisible') ?? false,
        value: prop('visible'),
        onChange(visible) {
          prop('onVisibleChange')?.({visible})
        },
      })),
      writing: bindable(() => ({defaultValue: false})),
    }
  },
  effects: ['trackFormControlState', 'trackFormSubmit'],
  on: {
    ...valueTransitions,
    'VISIBILITY.SET': {actions: ['setVisible']},
    HIDE: {actions: ['hide']},
    'TRIGGER.CLICK': [
      {guard: 'isKeyboardClick', actions: ['toggleVisible']},
      {actions: ['toggleVisible', 'focusInputEl']},
    ],
  },
  states: {
    ready: {},
  },
  implementations: {
    guards: {
      canWrite: ({event, scope}) => !refusesValue(dom.getInputEl(scope), event.value),
      isKeyboardClick: ({event}) => event.src === 'keyboard',
    },
    effects: {
      trackFormControlState({context, scope, send}) {
        return trackFormControl(dom.getInputEl(scope), {
          onFieldsetDisabledChange() {},
          onFormReset() {
            send({type: 'RESET', value: context.initial('value')})
            send({type: 'HIDE', src: 'reset'})
          },
        })
      },
      trackFormSubmit({scope, send}) {
        const form = dom.getInputEl(scope)?.form
        if (!form) {
          return
        }
        const hide = () => send({type: 'HIDE', src: 'form-submit'})
        form.addEventListener('submit', hide)
        return () => form.removeEventListener('submit', hide)
      },
    },
    actions: {
      writeElement({context, scope}) {
        writeControl({
          el: dom.getInputEl(scope),
          value: context.get('value'),
          writing: (writing) => context.set('writing', writing),
        })
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
      syncElement({context, scope}) {
        syncControl(dom.getInputEl(scope), context.get('value'))
      },
      revertElement({context, event, scope}) {
        if (event.type === 'TYPED') {
          revertControl({el: dom.getInputEl(scope), previous: context.get('value'), composing: event.composing})
        }
      },
      setVisible({context, event}) {
        if (event.type === 'VISIBILITY.SET') {
          context.set('visible', event.value)
        }
      },
      hide({context}) {
        context.set('visible', false)
      },
      toggleVisible({context}) {
        context.set('visible', !context.get('visible'))
      },
      focusInputEl({scope}) {
        dom.getInputEl(scope)?.focus()
      },
    },
  },
})

export {machine}
