import type {VariantObject} from 'unocss'

const SVG = 'svg:'

export const svgVariant: VariantObject = {
  name: 'svg',
  match: (matcher) =>
    matcher.startsWith(SVG)
      ? {matcher: matcher.slice(SVG.length), selector: (selector) => `${selector} svg`}
      : undefined,
}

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
  current: 'current',
}
