import {toEscapedSelector, type Rule} from 'unocss'

const CENTERED_WIDTHS = [
  ['wide', '62rem'],
  ['centered', '46rem'],
  ['focused', '30.5rem'],
] as const

const TURN_MEASURE = 'max(68ch, 86cqi)'

export const columnRules: Rule[] = [
  [
    /^chat-column$/,
    (_match, {rawSelector}) => {
      const selector = toEscapedSelector(rawSelector)
      const chosen = CENTERED_WIDTHS.map(
        ([choice, width]) => `[data-chat-width=${choice}] ${selector} {\n  max-width: ${width};\n}`,
      )
      return [`${selector} {\n  width: 100%;\n}`, ...chosen].join('\n')
    },
  ],
  [
    /^chat-measure$/,
    (_match, {rawSelector}) => {
      const selector = toEscapedSelector(rawSelector)
      const centered = CENTERED_WIDTHS.map(([choice]) => `[data-chat-width=${choice}] ${selector}`).join(',\n')
      return `${selector} {\n  max-width: ${TURN_MEASURE};\n}\n${centered} {\n  max-width: none;\n}`
    },
  ],
]
