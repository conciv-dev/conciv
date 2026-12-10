import {colors as paletteColors} from '@unocss/preset-wind4/theme'
import type {BlocklistRule} from 'unocss'

const NAMED_COLORS = Object.keys(paletteColors).filter((name) => name !== 'light' && name !== 'dark')
const COLOR_LITERAL = new RegExp(
  `\\[[^\\]]*(?:#[0-9a-f]{3,8}(?![a-z\\d-])|(?<![a-z\\d-])(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\\(|(?<![a-z\\d-])(?:${NAMED_COLORS.join('|')})(?![a-z\\d-]))`,
  'i',
)
const MARGIN = /^-?m[trblxyse]?-(?!auto$)/
const COLOR_UTILITY =
  '^(?:[\\w-]+:)*-?(?:bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-'
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const PALETTE = new RegExp(`${COLOR_UTILITY}(?:${Object.keys(paletteColors).join('|')})(?:-\\d{2,3})?$`)

export const blocklist: BlocklistRule[] = [
  [
    (raw) => COLOR_LITERAL.test(raw),
    {message: 'no color literal: use a token class (bg-base, color-muted …) or var(--chat-…) inside the bracket'},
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
