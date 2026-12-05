import type {BlocklistRule} from 'unocss'

const BRACKET = /[[\]]/
const MARGIN = /^-?m[trblxyse]?-(?!auto$)/

export const blocklist: BlocklistRule[] = [
  [
    (raw) => BRACKET.test(raw),
    {message: 'no arbitrary value: use a preset token, shortcut or named variant (packages/uno-preset/README.md)'},
  ],
  [
    (raw) => MARGIN.test(raw),
    {message: 'no margin except m*-auto: space boxes with the parent gap or padding (packages/uno-preset/README.md)'},
  ],
]
