import {toEscapedSelector, type Rule} from 'unocss'

const CHAT_INSET = 'calc(var(--spacing) * var(--chat-inset-step))'

const SIDES = [
  ['px', 'padding-inline'],
  ['ps', 'padding-inline-start'],
] as const

export const insetRules: Rule[] = SIDES.map(([prefix, property]) => [`${prefix}-chat-inset`, {[property]: CHAT_INSET}])

export const gutterRules: Rule[] = [['ps-chat-gutter', {'padding-inline-start': 'var(--chat-trace-gutter)'}]]

const LINE_SLACK = '(1lh - 1cap) / 2'

const EM_STEP = 'calc(var(--optical-scale, 1) * 0.25em)'

export const opticalRules: Rule[] = [
  [
    /^pad-optical-(\d+(?:\.\d+)?)$/,
    ([, step]) => ({
      '--optical-py': `calc(${EM_STEP} * ${step})`,
      '--optical-px': `calc(var(--optical-py) + ${LINE_SLACK})`,
      'padding-block': 'var(--optical-py)',
      'padding-inline': 'var(--optical-px)',
      gap: 'var(--optical-px)',
    }),
  ],
  [
    /^optical-inset-(\d+(?:\.\d+)?)$/,
    ([, step], {rawSelector}) =>
      [
        `@property --optical-inset {\n  syntax: '<length>';\n  inherits: true;\n  initial-value: 0px;\n}`,
        `${toEscapedSelector(rawSelector)} {\n  --optical-inset: calc(${EM_STEP} * ${step} + ${LINE_SLACK});\n}`,
      ].join('\n'),
  ],
  ['px-optical-inset', {'padding-inline': 'var(--optical-inset)'}],
  [
    'icon-line',
    {width: '1lh', height: '1lh', 'margin-inline': 'calc(var(--optical-py, 0px) - var(--optical-px, 0px))'},
  ],
  [
    /^text-cap-box$/,
    (_match, {rawSelector}) => {
      const selector = toEscapedSelector(rawSelector)
      return [
        `${selector} {\n  text-box: trim-both cap alphabetic;\n  min-height: 1lh;\n}`,
        `@supports (text-box: cap alphabetic) {\n  ${selector} {\n    padding-block: calc(${LINE_SLACK});\n  }\n}`,
      ].join('\n')
    },
  ],
]
