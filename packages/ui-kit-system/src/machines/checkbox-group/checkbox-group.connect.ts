import type {normalizeProps} from '@zag-js/solid'
import {parts} from './checkbox-group.anatomy.js'
import * as dom from './checkbox-group.dom.js'
import type {CheckboxGroupApi, CheckboxGroupService} from './checkbox-group.types.js'

function connect(service: CheckboxGroupService, normalize: typeof normalizeProps): CheckboxGroupApi {
  const {context, prop, scope, send, computed} = service
  const value = context.get('value')
  const interactive = computed('interactive')
  const atMax = computed('atMax')
  const isChecked = (item: string | undefined) => item !== undefined && value.some((each) => each === item)
  const setValue = (next: string[]) => send({type: 'VALUE.SET', value: next})
  const addValue = (item: string) => {
    if (interactive && !isChecked(item) && !atMax) {
      setValue([...value, item])
    }
  }
  const removeValue = (item: string) => {
    if (interactive) {
      setValue(value.filter((each) => each !== item))
    }
  }
  const items = () =>
    dom.getCheckboxEls(scope).map((input) => ({
      value: input.value,
      element: input.closest<HTMLElement>('[data-scope="checkbox"][data-part="root"]') ?? input,
      disabled: input.disabled,
    }))
  return {
    value,
    name: prop('name'),
    disabled: prop('disabled'),
    readOnly: prop('readOnly'),
    invalid: prop('invalid'),
    isChecked,
    setValue,
    addValue,
    removeValue,
    toggleValue: (item) => (isChecked(item) ? removeValue(item) : addValue(item)),
    setAll(checked) {
      if (!interactive) {
        return
      }
      const locked = new Set(items().flatMap((item) => (item.disabled ? [item.value] : [])))
      const enabled = items().flatMap((item) => (item.disabled ? [] : [item.value]))
      setValue(checked ? [...new Set([...value, ...enabled])] : value.filter((item) => locked.has(item)))
    },
    items,
    getItemProps({value: item}) {
      const checked = item === undefined ? undefined : isChecked(item)
      return {
        checked,
        onCheckedChange() {
          if (item !== undefined) {
            if (isChecked(item)) {
              removeValue(item)
            } else {
              addValue(item)
            }
          }
        },
        name: prop('name'),
        disabled: !!prop('disabled') || (atMax && !checked),
        readOnly: prop('readOnly'),
        invalid: !!prop('invalid'),
      }
    },
    getRootProps() {
      return normalize.element({
        ...parts.root.attrs,
        id: dom.getRootId(scope),
        role: 'group',
        'aria-labelledby': scope.ids?.label,
      })
    },
  }
}

export {connect}
