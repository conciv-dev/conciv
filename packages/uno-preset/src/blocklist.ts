import {colors as paletteColors} from '@unocss/preset-wind4/theme'
import type {BlocklistRule} from 'unocss'
import {colors} from './colors.js'

const MARGIN = /^-?m[trblxyse]?-(?!(?:auto|0)$)/
const PLAIN_Z_INDEX = /^-?z-(?:\d+|\[[^\]]+\])$/
const IMPORTANT = /(?:^|:)(?:!|important[:-])|!$/
const COLOR_UTILITY =
  '^(?:[\\w-]+:)*-?(?:bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-'
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const TEXT_COLOR = new RegExp(`^(?:[\\w-]+:)*text-(?:${Object.keys(colors).join('|')})(?:-[\\w]+)?$`)
const PALETTE = new RegExp(`${COLOR_UTILITY}(?:${Object.keys(paletteColors).join('|')})(?:-\\d{2,3})?$`)

export const blocklist: BlocklistRule[] = [
  [
    (raw) => MARGIN.test(raw),
    {message: 'no margin except m*-auto and the m*-0 reset: space boxes with the parent gap or padding'},
  ],
  [(raw) => PLAIN_Z_INDEX.test(raw), {message: 'no plain z-index: use a named layer (z-dropdown, z-modal-content …)'}],
  [
    (raw) => IMPORTANT.test(raw),
    {message: 'no ! override: fix the base class it fights (a variant, or a base that does not set the value)'},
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
    (raw) => TEXT_COLOR.test(raw),
    {message: 'text-* is a size: write a color as color-* (color-error, color-inherit …)'},
  ],
  [
    (raw) => PALETTE.test(raw),
    {message: 'no Tailwind palette color: use a class from the closed set (bg-base, color-muted, bg-error …)'},
  ],
]
