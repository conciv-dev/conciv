import type {VariantObject} from 'unocss'

function mediaVariant(name: string, query: string): VariantObject {
  const prefix = `${name}:`
  return {
    name,
    match: (matcher) =>
      matcher.startsWith(prefix) ? {matcher: matcher.slice(prefix.length), parent: `@media ${query}`} : undefined,
  }
}

const LIT = 'lit:'
const LIT_HANDLE = ':is(:hover,:focus-visible,:active)'
const RULER_AXES = ['n', 's', 'e', 'w']

export const litRuler: VariantObject = {
  name: 'lit',
  match: (matcher) =>
    matcher.startsWith(LIT)
      ? {
          matcher: matcher.slice(LIT.length),
          selector: (selector) =>
            RULER_AXES.map(
              (axis) =>
                `[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=${axis}]${LIT_HANDLE}) ${selector}[data-axis=${axis}]`,
            ).join(','),
        }
      : undefined,
}

const SVG = 'svg:'

export const deviceVariants: VariantObject[] = [
  mediaVariant('touch', '(hover: none)'),
  mediaVariant('pointer-fine', '(hover: hover) and (pointer: fine)'),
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
  current: 'state="active"',
  pending: 'state="pending"',
  vertical: 'orientation="vertical"',
  horizontal: 'orientation="horizontal"',
  disabled: 'disabled',
  readonly: 'readonly',
  highlighted: 'highlighted',
  selected: 'selected',
  active: 'active',
  focus: 'focus',
  'focus-visible': 'focus-visible',
  recording: 'recording',
  acting: 'acting',
  empty: 'empty',
}

export const ariaStates = {
  invalid: 'invalid="true"',
  current: 'current',
}
