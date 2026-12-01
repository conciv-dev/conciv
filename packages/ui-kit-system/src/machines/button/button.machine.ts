import {createMachine} from '@zag-js/core'
import {watchFieldsets} from '../watch-fieldsets.js'
import * as dom from './button.dom.js'
import type {ButtonSchema} from './button.types.js'

const machine = createMachine<ButtonSchema>({
  props({props}) {
    return {type: 'button', ...props}
  },
  initialState() {
    return 'ready'
  },
  context({bindable}) {
    return {
      pending: bindable(() => ({defaultValue: false})),
      error: bindable<unknown>(() => ({defaultValue: undefined})),
      formDisabled: bindable(() => ({defaultValue: false})),
      pressSource: bindable<ButtonSchema['context']['pressSource']>(() => ({defaultValue: undefined})),
    }
  },
  computed: {
    isDisabled: ({prop, context}) => !!prop('disabled') || context.get('formDisabled'),
  },
  effects: ['trackFormDisabled'],
  on: {
    PRESS: {guard: 'canPress', actions: ['pressRoot']},
    'PENDING.SET': {actions: ['setPending']},
    'ERROR.SET': {actions: ['setError']},
    'FORM_DISABLED.SET': {actions: ['setFormDisabled']},
  },
  states: {
    ready: {},
  },
  implementations: {
    guards: {
      canPress: ({computed, context}) => !computed('isDisabled') && !context.get('pending'),
    },
    effects: {
      trackFormDisabled({scope, send}) {
        const el = dom.getRootEl(scope)
        if (!el) {
          return
        }
        return watchFieldsets(el, (disabled) => send({type: 'FORM_DISABLED.SET', disabled}))
      },
    },
    actions: {
      pressRoot({context, event, scope}) {
        context.set('pressSource', event.src === 'agent' ? 'agent' : 'programmatic')
        dom.getRootEl(scope)?.click()
        context.set('pressSource', undefined)
      },
      setPending({context, event}) {
        if (event.type === 'PENDING.SET') {
          context.set('pending', event.pending)
        }
      },
      setError({context, event}) {
        if (event.type === 'ERROR.SET') {
          context.set('error', event.error)
        }
      },
      setFormDisabled({context, event}) {
        if (event.type === 'FORM_DISABLED.SET') {
          context.set('formDisabled', event.disabled)
        }
      },
    },
  },
})

export {machine}
