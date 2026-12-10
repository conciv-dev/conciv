import {colors as paletteColors} from '@unocss/preset-wind4/theme'
import type {BlocklistRule} from 'unocss'

const MARGIN = /^-?m[trblxyse]?-(?!auto$)/
const RETIRED_CHAT_NAME =
  /^(?:[\w-]+:)*-?(?:bg|text|color|border|ring|outline|fill|stroke|divide|rounded|font|ease|duration)-chat(?:-|$)/
const COLOR_UTILITY =
  '^(?:[\\w-]+:)*-?(?:bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-'
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const PALETTE = new RegExp(`${COLOR_UTILITY}(?:${Object.keys(paletteColors).join('|')})(?:-\\d{2,3})?$`)

export const blocklist: BlocklistRule[] = [
  [
    (raw) => MARGIN.test(raw),
    {message: 'no margin except m*-auto: space boxes with the parent gap or padding (packages/uno-preset/README.md)'},
  ],
  [
    (raw) => RETIRED_CHAT_NAME.test(raw),
    {message: 'retired chat- name: use the Wind4 key or the antfu color name (docs/specs/uno-preset-thin.md)'},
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
