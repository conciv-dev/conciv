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

const SPACING_STEPS = ['0', 'px', '0.5', '1', '1.5', '2', '2.5', '3', '4', '6', '8']
const SIZE_STEPS = [
  '0',
  'px',
  '0.5',
  '1',
  '1.5',
  '2',
  '3',
  '3.5',
  '4',
  '4.5',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '14',
  '16',
  '20',
  '24',
  '32',
  '40',
  '48',
  '56',
]
const NAMED_SIZES = '3xs 256px, 2xs 288px, xs 320px, sm 384px, md 448px, lg 512px, xl 576px, 2xl 672px, 3xl 768px …'
const SIDE = '(?:[xytrblse]|b[se]|i[se])?'
const SPACING_UTILITY = `p${SIDE}|m${SIDE}|gap(?:-[xy])?|space-[xy]|inset(?:-[xyse])?|top|right|bottom|left|start|end|translate(?:-[xyz])?|scroll-[mp]${SIDE}|indent|border-spacing(?:-[xy])?`
const STEP_CLASS = new RegExp(
  String.raw`^(?:.*:)?(?<utility>-?(?:(?<size>(?:min-|max-)?(?:w|h|size))|${SPACING_UTILITY}))-(?<step>\d+(?:\.\d+)?)$`,
)

function offListStep(raw: string): {utility: string; step: number; allowed: number[]; size: boolean} | undefined {
  const groups = STEP_CLASS.exec(raw)?.groups
  if (groups?.utility === undefined || groups.step === undefined) return undefined
  const size = groups.size !== undefined
  const steps = size ? SIZE_STEPS : SPACING_STEPS
  if (steps.includes(groups.step)) return undefined
  return {utility: groups.utility, step: Number(groups.step), allowed: steps.map(Number).filter(Number.isFinite), size}
}

function offListMessage(raw: string): string {
  const off = offListStep(raw)
  if (off === undefined) return 'off-list spacing or size number (packages/uno-preset/README.md)'
  const {utility, step, allowed, size} = off
  const below = allowed.findLast((value) => value < step)
  const above = allowed.find((value) => value > step)
  if (size && above === undefined)
    return `${utility}-${step} is above 56: use a named size (${NAMED_SIZES}) or a bracket for a one-off (packages/uno-preset/README.md)`
  const nearest = [below, above].filter((value) => value !== undefined).map((value) => `${utility}-${value}`)
  const bracket = above === undefined ? ', or a bracket where the site needs its own value' : ''
  return `${utility}-${step} is off the ${size ? 'size' : 'spacing'} list: use ${nearest.join(' or ')}${bracket} (packages/uno-preset/README.md)`
}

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
  [(raw) => offListStep(raw) !== undefined, {message: offListMessage}],
]
