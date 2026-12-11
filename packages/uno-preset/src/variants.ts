import type {VariantObject} from 'unocss'

const TOUCH = 'touch:'

export const variants: VariantObject[] = [
  {
    name: 'touch',
    match: (matcher) =>
      matcher.startsWith(TOUCH) ? {matcher: matcher.slice(TOUCH.length), parent: '@media (hover: none)'} : undefined,
  },
]

export const dataStates = {
  open: 'state="open"',
  closed: 'state="closed"',
  checked: 'state="checked"',
  vertical: 'orientation="vertical"',
  horizontal: 'orientation="horizontal"',
  disabled: 'disabled',
  readonly: 'readonly',
  highlighted: 'highlighted',
  selected: 'selected',
  active: 'active',
  'focus-visible': 'focus-visible',
}

export const ariaStates = {
  invalid: 'invalid="true"',
  current: 'current',
}
