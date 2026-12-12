import {generateThemeVariable} from '@unocss/preset-wind4/utils'
import {toEscapedSelector, type Preset, type Rule} from 'unocss'
import {ease, shadow} from './theme.js'

const CHAT_INSET = 'calc(var(--spacing) * var(--chat-inset-step))'

const LINE_SLACK = '(1lh - 1cap) / 2'

const EM_STEP = 'calc(var(--optical-scale, 1) * 0.25em)'

export const opticalInset = {name: '--optical-inset', syntax: '<length>', inherits: true, initial: '0px'}

export const animationEase: Preset = {
  name: '@internal/uno-preset/animation-ease',
  rules: Object.keys(ease).map((key): Rule => [
    `animate-ease-${key}`,
    {'animation-timing-function': generateThemeVariable('ease', key)},
  ]),
}

export const rules: Rule[] = [
  ...Object.keys(shadow).map((key): Rule => [`shadow-${key}`, {'box-shadow': generateThemeVariable('shadow', key)}]),
  ['px-chat-inset', {'padding-inline': CHAT_INSET}],
  ['ps-chat-inset', {'padding-inline-start': CHAT_INSET}],
  ['ps-chat-gutter', {'padding-inline-start': 'var(--chat-trace-gutter)'}],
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
