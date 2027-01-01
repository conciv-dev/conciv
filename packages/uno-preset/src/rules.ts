import {defineRule, type RuleDefinition} from './define-rule.js'

const CHAT_INSET = 'calc(var(--spacing) * var(--chat-inset-step))'

const LINE_SLACK = '(1lh - 1cap) / 2'

const EM_STEP = 'calc(var(--optical-scale, 1) * 0.25em)'

const STEP = String.raw`\d+(?:\.\d+)?`

const ICON_SIZES: Record<string, string> = {xs: '1ex', sm: '1cap', md: '1em', lg: '0.875lh', xl: '1lh'}

const INLINE_PADDING = ['px', 'ps', 'pe', 'pr', 'pl'] as const

const BLOCK_PADDING = ['py', 'pbs', 'pbe', 'pt', 'pb'] as const

const PADDING_GROUPS = ['p', ...INLINE_PADDING, ...BLOCK_PADDING] as const

const opticalPadding = (step: string) => ({
  '--optical-py': `calc(${EM_STEP} * ${step})`,
  '--optical-px': `calc(var(--optical-py) + ${LINE_SLACK})`,
  'padding-block': 'var(--optical-py)',
  'padding-inline': 'var(--optical-px)',
})

export const ruleDefinitions: readonly RuleDefinition[] = [
  defineRule({name: 'px-chat-inset', css: {'padding-inline': CHAT_INSET}, replaces: INLINE_PADDING}),
  defineRule({name: 'ps-chat-inset', css: {'padding-inline-start': CHAT_INSET}, replaces: ['ps']}),
  defineRule({
    name: 'icon',
    value: 'xs|sm|md|lg|xl',
    css: (step) => ({'--icon-size': ICON_SIZES[step]}),
    replaces: [],
  }),
  defineRule({name: 'ps-chat-gutter', css: {'padding-inline-start': 'var(--chat-trace-gutter)'}, replaces: ['ps']}),
  defineRule({name: 'pad-optical', value: STEP, css: opticalPadding, replaces: [...PADDING_GROUPS]}),
  defineRule({
    name: 'row-optical',
    value: STEP,
    css: (step) => ({...opticalPadding(step), gap: 'var(--optical-px)'}),
    replaces: [...PADDING_GROUPS, 'gap'],
  }),
  defineRule({
    name: 'row-x-optical',
    value: STEP,
    css: (step) => ({...opticalPadding(step), 'column-gap': 'var(--optical-px)'}),
    replaces: [...PADDING_GROUPS, 'gap-x'],
  }),
  defineRule({
    name: 'optical-inset',
    value: STEP,
    css: (step, selector) =>
      [
        `@property --optical-inset {\n  syntax: '<length>';\n  inherits: true;\n  initial-value: 0px;\n}`,
        `${selector} {\n  --optical-inset: calc(${EM_STEP} * ${step} + ${LINE_SLACK});\n}`,
      ].join('\n'),
    replaces: [],
  }),
  defineRule({name: 'px-optical-inset', css: {'padding-inline': 'var(--optical-inset)'}, replaces: INLINE_PADDING}),
  defineRule({
    name: 'text-cap-box',
    css: (selector) =>
      [
        `${selector} {\n  text-box: trim-both cap alphabetic;\n  min-height: 1lh;\n}`,
        `@supports (text-box: cap alphabetic) {\n  ${selector} {\n    padding-block: calc(${LINE_SLACK});\n  }\n}`,
      ].join('\n'),
    replaces: ['min-h', ...BLOCK_PADDING],
  }),
]
