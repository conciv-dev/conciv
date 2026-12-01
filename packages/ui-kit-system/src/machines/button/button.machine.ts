import {createMachine} from '@zag-js/core'
import {trackFormControl} from '@zag-js/dom-query'
import {createLiveRegion} from '@zag-js/live-region'
import * as dom from './button.dom.js'
import type {ButtonSchema} from './button.types.js'

const pendingAnnounceDelay = 1000

const machine = createMachine<ButtonSchema>({
  props({props}) {
    return {type: 'button', pendingAnnouncement: 'Loading', ...props}
  },
  initialState() {
    return 'idle'
  },
  context({bindable}) {
    return {
      error: bindable<unknown>(() => ({defaultValue: undefined})),
      formDisabled: bindable(() => ({defaultValue: false})),
      pressSource: bindable<ButtonSchema['context']['pressSource']>(() => ({defaultValue: undefined})),
    }
  },
  computed: {
    isDisabled: ({prop, context}) => !!prop('disabled') || context.get('formDisabled'),
  },
  effects: ['trackFormControlState'],
  on: {
    'ERROR.SET': {actions: ['setError']},
    'FORM_DISABLED.SET': {actions: ['setFormDisabled']},
  },
  states: {
    idle: {
      on: {
        PRESS: {guard: 'isEnabled', actions: ['pressRoot']},
        'PENDING.START': {target: 'pending'},
      },
    },
    pending: {
      effects: ['announcePending'],
      on: {
        'PENDING.END': {target: 'idle'},
      },
    },
  },
  implementations: {
    guards: {
      isEnabled: ({computed}) => !computed('isDisabled'),
    },
    effects: {
      trackFormControlState({scope, send}) {
        return trackFormControl(dom.getRootEl(scope), {
          onFieldsetDisabledChange(disabled) {
            send({type: 'FORM_DISABLED.SET', disabled})
          },
          onFormReset() {},
        })
      },
      announcePending({prop, scope}) {
        const text = prop('pendingAnnouncement') ?? ''
        if (text === '') {
          return
        }
        const region = createLiveRegion({
          level: 'polite',
          document: scope.getDoc(),
          root: () => dom.getRootEl(scope)?.closest<HTMLElement>('[role="dialog"]') ?? null,
        })
        const timer = setTimeout(() => region.announce(text), pendingAnnounceDelay)
        return () => {
          clearTimeout(timer)
          region.destroy()
        }
      },
    },
    actions: {
      pressRoot({context, event, scope}) {
        context.set('pressSource', event.src === 'agent' ? 'agent' : 'programmatic')
        dom.getRootEl(scope)?.click()
        context.set('pressSource', undefined)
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
