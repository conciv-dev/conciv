import {dataAttr} from '@zag-js/dom-query'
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

  const typing = dom.typingProps({writing: () => context.get('writing'), send})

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
          ...typing,
        }),
      }
    },
    getTextareaProps() {
      return {
        ...normalize.textarea({
          ...rootProps(),
          ...typing,
        }),
      }
    },
  }
}

export {connect}
