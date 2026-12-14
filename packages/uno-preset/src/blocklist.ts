import {colors as paletteColors} from '@unocss/preset-wind4/theme'
import type {BlocklistRule} from 'unocss'

const MARGIN = /^-?m[trblxyse]?-(?!auto$)/
const PLAIN_Z_INDEX = /^-?z-(?:\d+|\[[^\]]+\])$/
const IMPORTANT = /(?:^|:)(?:!|important:)|!$/
const VARIANTS = '^(?:[\\w-]+:)*-?'
const COLOR_PREFIX =
  'bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|placeholder'
const COLOR_UTILITY = `${VARIANTS}(?:${COLOR_PREFIX}|shadow)-`
const OLD_CHAT_COLOR = new RegExp(`${VARIANTS}(?:${COLOR_PREFIX})-chat-`)
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const PALETTE = new RegExp(`${COLOR_UTILITY}(?:${Object.keys(paletteColors).join('|')})(?:-\\d{2,3})?$`)

export const blocklist: BlocklistRule[] = [
  [
    (raw) => IMPORTANT.test(raw),
    {
      message:
        'no !important: kit parts merge your class over theirs with cn(); beat an inline style with the style prop (packages/uno-preset/README.md)',
    },
  ],
  [
    PLAIN_Z_INDEX,
    {message: 'no plain z-index: use a layer from the ladder (z-dropdown, z-tooltip …, packages/uno-preset/README.md)'},
  ],
  [
    (raw) => OLD_CHAT_COLOR.test(raw),
    {message: 'no old chat color: use a class from the closed set (bg-base, color-muted, border-strong …)'},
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
      message: 'no one-off transparency: use a -soft token from the closed set (packages/ui-kit-system/src/tokens.css)',
    },
  ],
  [
    (raw) => PALETTE.test(raw),
    {message: 'no Tailwind palette color: use a class from the closed set (bg-base, color-muted, bg-error …)'},
  ],
]
