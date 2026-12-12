import {generateThemeVariable} from '@unocss/preset-wind4/utils'
import {toEscapedSelector, type Rule} from 'unocss'
import {duration, shadow} from './theme.js'

const INSET = 'calc(var(--spacing) * var(--chat-inset-step))'

const LINE_SLACK = '(1lh - 1cap) / 2'

const EM_STEP = 'calc(var(--optical-scale, 1) * 0.25em)'

export const opticalInset = {name: '--optical-inset', syntax: '<length>', inherits: true, initial: '0px'}

export const rules: Rule[] = [
  ...Object.keys(shadow).map((key): Rule => [`shadow-${key}`, {'box-shadow': generateThemeVariable('shadow', key)}]),
  ...Object.keys(duration).map((key): Rule => {
    const value = generateThemeVariable('duration', key)
    return [`duration-${key}`, {'--un-duration': value, 'transition-duration': value}]
  }),
  ['px-inset', {'padding-inline': INSET}],
  ['ps-inset', {'padding-inline-start': INSET}],
  ['pe-inset', {'padding-inline-end': INSET}],
  ['ps-trace-gutter', {'padding-inline-start': 'var(--chat-trace-gutter)'}],
  ['w-trace-gutter', {width: 'var(--chat-trace-gutter)'}],
  [
    /^pad-optical-(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/,
    ([, step, gap]) => ({
      '--optical-py': `calc(${EM_STEP} * ${step})`,
      '--optical-px': `calc(var(--optical-py) + ${LINE_SLACK})`,
      'padding-block': 'var(--optical-py)',
      'padding-inline': 'var(--optical-px)',
      gap: gap === undefined ? 'var(--optical-px)' : `calc(var(--spacing) * ${gap})`,
    }),
  ],
  [
    /^optical-inset-(\d+(?:\.\d+)?)$/,
    ([, step]) => ({[opticalInset.name]: `calc(${EM_STEP} * ${step} + ${LINE_SLACK})`}),
  ],
  ['px-optical-inset', {'padding-inline': `var(${opticalInset.name})`}],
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
