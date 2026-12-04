import {ariaAttr, dataAttr} from '@zag-js/dom-query'
import type {normalizeProps} from '@zag-js/solid'
import {checkboxGroupAnatomy} from './checkbox-group.anatomy.js'
import * as dom from './checkbox-group.dom.js'
import type {CheckboxGroupApi, CheckboxGroupService} from './checkbox-group.types.js'

const parts = checkboxGroupAnatomy.build()

function connect(service: CheckboxGroupService, normalize: typeof normalizeProps): CheckboxGroupApi {
  const {context, prop, scope, send, computed} = service
  const value = context.get('value')
  const disabled = computed('isDisabled')
  const interactive = computed('isInteractive')
  const readOnly = !!prop('readOnly')
  const invalid = !!prop('invalid')
  const checked = (each: string) => context.get('value').includes(each)

  return {
    value,
    getValue: () => context.get('value'),
    setValue(next) {
      send({type: 'VALUE.SET', value: next})
    },
    focus() {
      const first = (prop('allValues') ?? []).find((each) => !dom.isCheckboxDisabled(scope, each))
      dom.getCheckboxEl(scope, first ?? '')?.focus()
    },
    name: prop('name'),
    disabled,
    readOnly,
    invalid,
    checked,
    setChild(child, next) {
      send({type: 'CHILD.SET', value: child, checked: next})
    },
    setAll(next) {
      send({type: 'ALL.SET', checked: next})
    },
    internal: {
      items: () =>
        (prop('allValues') ?? []).map((each) => ({
          value: each,
          element: dom.getCheckboxEl(scope, each),
          disabled: dom.isCheckboxDisabled(scope, each),
        })),
    },
    getItemProps(child) {
      return {
        checked: checked(child),
        onCheckedChange() {
          if (interactive) {
            send({type: 'CHILD.SET', value: child, checked: !checked(child)})
          }
        },
        name: prop('name'),
        disabled,
        readOnly,
        invalid,
      }
    },
    getRootProps() {
      return normalize.element({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        dir: prop('dir'),
        role: 'group',
        'aria-disabled': ariaAttr(disabled),
        'data-disabled': dataAttr(disabled),
        'data-readonly': dataAttr(readOnly),
        'data-invalid': dataAttr(invalid),
      })
    },
  }
}

export {connect}
