import {ariaAttr, dataAttr, getNativeEvent, isComposingEvent, isLeftClick, isVirtualClick} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {parts as inputParts} from '../input/input.anatomy.js'
import {anatomy} from '@zag-js/password-input'
import * as dom from './password-field.dom.js'
import type {PasswordFieldApi, PasswordFieldService} from './password-field.types.js'

const parts = anatomy.build()

const defaultTrigger = (visible: boolean) => (visible ? 'Hide password' : 'Show password')

const autofillIgnored = {
  'data-1p-ignore': '',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
  'data-protonpass-ignore': 'true',
}

function connect(service: PasswordFieldService, normalize: typeof normalizeProps): PasswordFieldApi {
  const {context, prop, scope, send} = service
  const value = context.get('value')
  const visible = context.get('visible')
  const filled = value !== ''
  const disabled = !!prop('disabled')
  const readOnly = !!prop('readOnly')
  const invalid = !!prop('invalid')
  const required = !!prop('required')
  const interactive = !(readOnly || disabled)
  const triggerLabel = prop('translations')?.visibilityTrigger ?? defaultTrigger
  const shown = visible ? 'visible' : 'hidden'
  const flags = {
    'data-disabled': dataAttr(disabled),
    'data-invalid': dataAttr(invalid),
    'data-readonly': dataAttr(readOnly),
  }

  function typed({next, composing}: {next: string; composing: boolean}) {
    if (context.get('writing')) {
      return
    }
    send({type: 'TYPED', value: next, composing})
  }

  return {
    value,
    visible,
    disabled,
    invalid,
    getValue: () => context.get('value'),
    setValue(next) {
      send({type: 'VALUE.SET', value: next})
    },
    clear() {
      send({type: 'VALUE.SET', value: ''})
    },
    focus() {
      dom.getInputEl(scope)?.focus()
    },
    isVisible: () => context.get('visible'),
    setVisible(next) {
      send({type: 'VISIBILITY.SET', value: next})
    },
    toggleVisible() {
      send({type: 'VISIBILITY.SET', value: !context.get('visible')})
    },
    getRootProps() {
      return normalize.element({...parts.root.attrs, dir: prop('dir'), ...flags})
    },
    getLabelProps() {
      return normalize.label({
        ...parts.label.attrs,
        htmlFor: dom.getInputId(scope),
        ...flags,
        'data-required': dataAttr(required),
      })
    },
    getInputProps() {
      return normalize.input({
        ...parts.input.attrs,
        id: dom.getInputId(scope),
        autoCapitalize: 'off',
        name: prop('name'),
        autoComplete: prop('autoComplete'),
        spellCheck: false,
        type: visible ? 'text' : 'password',
        'data-state': shown,
        'aria-invalid': ariaAttr(invalid),
        ...flags,
        ...(prop('ignorePasswordManagers') ? autofillIgnored : {}),
        ...inputParts.root.attrs,
        dir: prop('dir'),
        value,
        disabled,
        readOnly,
        required,
        'data-filled': dataAttr(filled),
        'data-required': dataAttr(required),
        onInput: (event) => typed({next: event.currentTarget.value, composing: isComposingEvent(event)}),
        onCompositionEnd: (event) => typed({next: event.currentTarget.value, composing: false}),
      })
    },
    getVisibilityTriggerProps() {
      return normalize.button({
        ...parts.visibilityTrigger.attrs,
        type: 'button',
        'aria-controls': dom.getInputId(scope),
        'data-readonly': dataAttr(readOnly),
        disabled,
        'data-disabled': dataAttr(disabled),
        'data-state': shown,
        'aria-label': triggerLabel(visible),
        onPointerDown(event) {
          if (!isLeftClick(event) || !interactive) {
            return
          }
          event.preventDefault()
          send({type: 'TRIGGER.CLICK', src: 'pointer'})
        },
        onClick(event) {
          if (!isVirtualClick(getNativeEvent(event)) || !interactive) {
            return
          }
          send({type: 'TRIGGER.CLICK', src: 'keyboard'})
        },
      })
    },
    getIndicatorProps() {
      return normalize.element({...parts.indicator.attrs, 'aria-hidden': true, 'data-state': shown, ...flags})
    },
    getControlProps() {
      return normalize.element({...parts.control.attrs, ...flags})
    },
  }
}

export {connect}
