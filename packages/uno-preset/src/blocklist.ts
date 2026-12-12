import {colors as paletteColors} from '@unocss/preset-wind4/theme'
import type {BlocklistRule} from 'unocss'
import {colors} from './colors.js'

const MARGIN = /^-?m[trblxyse]?-(?!(?:auto|0)$)/
const PLAIN_Z_INDEX = /^-?z-(?:\d+|\[[^\]]+\])$/
const BANG_BEFORE_OR_AFTER = /(?:^|:)!|!$/
const IMPORTANT_VARIANT = /(?:^|:)important[:-]/
const COLOR_UTILITY =
  '^(?:[\\w-]+:)*-?(?:bg|text|color|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-'
const VARIABLE_SHORTHAND = new RegExp(`${COLOR_UTILITY}\\$`)
const TRANSPARENCY = new RegExp(`${COLOR_UTILITY}[\\w-]+\\/[\\d.]+$`)
const TEXT_COLOR = new RegExp(`^(?:[\\w-]+:)*text-(?:${Object.keys(colors).join('|')})(?:-[\\w]+)?$`)
const PALETTE = new RegExp(`${COLOR_UTILITY}(?:${Object.keys(paletteColors).join('|')})(?:-\\d{2,3})?$`)

const NO_IMPORTANT = {
  message: 'no ! override: fix the base class it fights (a variant, or a base that does not set the value)',
}

export const blocklist: BlocklistRule[] = [
  [MARGIN, {message: 'no margin except m*-auto and the m*-0 reset: space boxes with the parent gap or padding'}],
  [PLAIN_Z_INDEX, {message: 'no plain z-index: use a named layer (z-dropdown, z-modal-content …)'}],
  [BANG_BEFORE_OR_AFTER, NO_IMPORTANT],
  [IMPORTANT_VARIANT, NO_IMPORTANT],
  [
    VARIABLE_SHORTHAND,
    {message: 'no CSS variable shorthand: use a class from the closed set (bg-base, color-muted, bg-error …)'},
  ],
  [
    TRANSPARENCY,
    {
      message:
        'no one-off transparency: use a -soft token from the closed set (packages/ui-kit-system/docs/plugin-tokens.md)',
    },
  ],
  [TEXT_COLOR, {message: 'text-* is a size: write a color as color-* (color-error, color-inherit …)'}],
  [PALETTE, {message: 'no Tailwind palette color: use a class from the closed set (bg-base, color-muted, bg-error …)'}],
]
