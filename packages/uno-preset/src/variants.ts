import type {VariantObject} from 'unocss'

const IN_THREAD = 'in-thread:'

export const inThread: VariantObject = {
  name: 'in-thread',
  match: (matcher) =>
    matcher.startsWith(IN_THREAD)
      ? {matcher: matcher.slice(IN_THREAD.length), selector: (selector) => `[data-thread-list] ${selector}`}
      : undefined,
}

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
const ICON = 'icon:'

export const deviceVariants: VariantObject[] = [
  mediaVariant('touch', '(hover: none)'),
  mediaVariant('can-hover', '(hover: hover)'),
  mediaVariant('pointer-fine', '(hover: hover) and (pointer: fine)'),
  {
    name: 'svg',
    match: (matcher) =>
      matcher.startsWith(SVG)
        ? {matcher: matcher.slice(SVG.length), selector: (selector) => `${selector} svg`}
        : undefined,
  },
  {
    name: 'icon',
    match: (matcher) =>
      matcher.startsWith(ICON)
        ? {matcher: matcher.slice(ICON.length), selector: (selector) => `:where(${selector} svg)`}
        : undefined,
  },
]

export const dataStates = {
  open: 'state="open"',
  closed: 'state="closed"',
  checked: 'state="checked"',
  on: 'state="on"',
  current: 'state="active"',
  pending: 'state="pending"',
  vertical: 'orientation="vertical"',
  horizontal: 'orientation="horizontal"',
  'swipe-up': 'swipe-direction="up"',
  'swipe-down': 'swipe-direction="down"',
  'swipe-left': 'swipe-direction="left"',
  'swipe-right': 'swipe-direction="right"',
  'type-error': 'type="error"',
  'type-success': 'type="success"',
  floating: 'floating="true"',
  autohide: 'autohide="true"',
  'active-true': 'active="true"',
  disabled: 'disabled',
  readonly: 'readonly',
  invalid: 'invalid',
  highlighted: 'highlighted',
  selected: 'selected',
  active: 'active',
  focus: 'focus',
  'focus-visible': 'focus-visible',
  dragging: 'dragging',
  recording: 'recording',
  shown: 'shown',
  placed: 'placed',
  hover: 'hover',
  scrolling: 'scrolling',
  overlap: 'overlap',
  acting: 'acting',
  empty: 'empty',
  'overflow-x': 'overflow-x',
  'overflow-y': 'overflow-y',
  'code-header': 'code-header',
  'code-corner': 'code-corner',
  'code-surface': 'code-surface',
  'pass-through': 'pass-through',
  topmost: 'topmost',
  behind: 'behind',
  'axis-n': 'axis="n"',
  'axis-s': 'axis="s"',
  'axis-e': 'axis="e"',
  'axis-w': 'axis="w"',
  'axis-ne': 'axis="ne"',
  'axis-nw': 'axis="nw"',
  'axis-se': 'axis="se"',
  'axis-sw': 'axis="sw"',
}

export const ariaStates = {
  invalid: 'invalid="true"',
  current: 'current',
}
