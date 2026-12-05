import {toEscapedSelector, type Rule} from 'unocss'

const COLUMN_WIDTH = '46rem'

const CHOSEN_WIDTHS = [
  ['focused', '30.5rem'],
  ['wide', '62rem'],
] as const

export const columnRules: Rule[] = [
  [
    /^chat-column$/,
    (_match, {rawSelector}) => {
      const selector = toEscapedSelector(rawSelector)
      const chosen = CHOSEN_WIDTHS.map(
        ([choice, width]) => `[data-chat-width=${choice}] ${selector} {\n  max-width: ${width};\n}`,
      )
      return [`${selector} {\n  width: 100%;\n  max-width: ${COLUMN_WIDTH};\n}`, ...chosen].join('\n')
    },
  ],
  ['chat-bubble', {width: 'fit-content', 'max-width': 'min(82%, 64ch)'}],
]
