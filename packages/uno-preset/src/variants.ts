import type {VariantObject} from 'unocss'

function mediaVariant(name: string, query: string): VariantObject {
  const prefix = `${name}:`
  return {
    name,
    match: (matcher) =>
      matcher.startsWith(prefix) ? {matcher: matcher.slice(prefix.length), parent: `@media ${query}`} : undefined,
  }
}

const SVG = 'svg:'

export const deviceVariants: VariantObject[] = [
  mediaVariant('touch', '(hover: none)'),
  {
    name: 'svg',
    match: (matcher) =>
      matcher.startsWith(SVG)
        ? {matcher: matcher.slice(SVG.length), selector: (selector) => `${selector} svg`}
        : undefined,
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
