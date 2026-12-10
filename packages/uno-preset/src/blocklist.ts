import type {BlocklistRule} from 'unocss'

const BRACKET = /[[\]]/
const MARGIN = /^-?m[trblxyse]?-(?!auto$)/
const COLOR_UTILITY =
  '^(?:[\\w-]+:)*-?(?:bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-'
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const PALETTE = new RegExp(
  `${COLOR_UTILITY}(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3})$`,
)

export const blocklist: BlocklistRule[] = [
  [
    (raw) => BRACKET.test(raw),
    {message: 'no arbitrary value: use a preset token, shortcut or named variant (packages/uno-preset/README.md)'},
  ],
  [
    (raw) => MARGIN.test(raw),
    {message: 'no margin except m*-auto: space boxes with the parent gap or padding (packages/uno-preset/README.md)'},
  ],
  [
    (raw) => VARIABLE_SHORTHAND.test(raw),
    {message: 'no CSS variable shorthand: use a class from the closed set (bg-base, color-muted, bg-error …)'},
  ],
  [
    (raw) => TRANSPARENCY.test(raw),
    {
      message:
        'no one-off transparency: use a -soft token from the closed set (packages/ui-kit-system/docs/plugin-tokens.md)',
    },
  ],
  [
    (raw) => PALETTE.test(raw),
    {message: 'no Tailwind palette color: use a class from the closed set (bg-base, color-muted, bg-error …)'},
  ],
]
