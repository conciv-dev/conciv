import {createMachine} from '@zag-js/core'
import {trackFormControl} from '@zag-js/dom-query'
import {writeValue} from '../input/input.dom.js'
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
    'VALUE.SET': {guard: 'canWrite', actions: ['writeElement', 'setValue', 'syncElement']},
    TYPED: {actions: ['setValue', 'revertElement']},
    RESET: {actions: ['setValue', 'syncElement']},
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
      canWrite: ({event, scope}) => !(dom.getInputEl(scope)?.type === 'file' && event.value !== ''),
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
      writeElement({context, event, scope}) {
        const el = dom.getInputEl(scope)
        if (!el || el.value === event.value) {
          return
        }
        context.set('writing', true)
        writeValue(el, event.value)
        context.set('writing', false)
      },
      setValue({context, event}) {
        context.set('value', event.value)
      },
      syncElement({context, scope}) {
        const el = dom.getInputEl(scope)
        const value = context.get('value')
        if (el && el.value !== value) {
          el.value = value
        }
      },
      revertElement({context, event, scope}) {
        const el = dom.getInputEl(scope)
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
