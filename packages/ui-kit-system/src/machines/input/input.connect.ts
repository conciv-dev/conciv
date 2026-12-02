import {dataAttr, isComposingEvent} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {parts} from './input.anatomy.js'
import * as dom from './input.dom.js'
import type {InputApi, InputService} from './input.types.js'

function connect(service: InputService, normalize: typeof normalizeProps): InputApi {
  const {context, prop, scope, send} = service
  const value = context.get('value')
  const filled = value !== ''
  const disabled = !!prop('disabled')
  const readOnly = !!prop('readOnly')
  const required = !!prop('required')

  function typed({next, composing}: {next: string; composing: boolean}) {
    if (context.get('writing')) {
      return
    }
    send({type: 'TYPED', value: next, composing})
  }

  const rootProps = () => ({
    ...parts.root.attrs,
    id: dom.getRootId(scope),
    dir: prop('dir'),
    value,
    disabled,
    readOnly,
    required,
    'data-filled': dataAttr(filled),
    'data-disabled': dataAttr(disabled),
    'data-readonly': dataAttr(readOnly),
    'data-required': dataAttr(required),
  })

  return {
    value,
    filled,
    setValue(next) {
      send({type: 'VALUE.SET', value: next})
    },
    clear() {
      send({type: 'VALUE.SET', value: ''})
    },
    getInputProps() {
      return {
        ...normalize.input({
          ...rootProps(),
          onInput: (event) => typed({next: event.currentTarget.value, composing: isComposingEvent(event)}),
          onCompositionEnd: (event) => typed({next: event.currentTarget.value, composing: false}),
        }),
      }
    },
    getTextareaProps() {
      return {
        ...normalize.textarea({
          ...rootProps(),
          onInput: (event) => typed({next: event.currentTarget.value, composing: isComposingEvent(event)}),
          onCompositionEnd: (event) => typed({next: event.currentTarget.value, composing: false}),
        }),
      }
    },
  }
}

export {connect}
