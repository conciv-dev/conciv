import type {Rule} from 'unocss'

const CENTERED_WIDTHS = [
  ['wide', '62rem'],
  ['centered', '46rem'],
  ['focused', '30.5rem'],
] as const

const TURN_MEASURE = 'max(68ch, 86cqi)'

function chosenWidth(choice: string): (selector: string) => string {
  return (selector) => `[data-chat-width=${choice}] ${selector}`
}

export const columnRules: Rule[] = [
  [
    /^chat-column$/,
    function* (_match, {symbols}) {
      yield {width: '100%'}
      for (const [choice, width] of CENTERED_WIDTHS) yield {[symbols.selector]: chosenWidth(choice), 'max-width': width}
    },
  ],
  [
    /^chat-measure$/,
    function* (_match, {symbols}) {
      yield {'max-width': TURN_MEASURE}
      for (const [choice] of CENTERED_WIDTHS) yield {[symbols.selector]: chosenWidth(choice), 'max-width': 'none'}
    },
  ],
]
