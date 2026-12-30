export const TOKEN_ROLES = [
  'spacing',
  'color',
  'font-size',
  'line-height',
  'letter-spacing',
  'radius',
  'size',
  'border',
  'shadow',
] as const

export type TokenRole = (typeof TOKEN_ROLES)[number]

const SPACING_PROPERTY = /^(?:gap|row-gap|column-gap|padding|margin|inset)(?:-|$)/

const COLOUR_PROPERTY =
  /^(?:color|background-color|border-color|border-(?:top|right|bottom|left|block|inline)(?:-start|-end)?-color|outline-color)$/

const FONT_SIZE_PROPERTY = /^font(?:-size)?$/

const LINE_HEIGHT_PROPERTY = /^line-height$/

const LETTER_SPACING_PROPERTY = /^letter-spacing$/

const RADIUS_PROPERTY = /^border-(?:(?:top|bottom)-(?:left|right)-)?radius$/

const SIZE_PROPERTY = /^(?:(?:min|max)-)?(?:width|height|inline-size|block-size)$/

const BORDER_WIDTH_PROPERTY =
  /^(?:border-(?:(?:top|right|bottom|left|block|inline)(?:-start|-end)?-)?width|stroke-width)$/

const SHADOW_PROPERTY = /^box-shadow$/

const SPACING_ROLE: readonly TokenRole[] = ['spacing']

const COLOUR_ROLE: readonly TokenRole[] = ['color']

const FONT_SIZE_ROLE: readonly TokenRole[] = ['font-size']

const LINE_HEIGHT_ROLE: readonly TokenRole[] = ['line-height']

const LETTER_SPACING_ROLE: readonly TokenRole[] = ['letter-spacing']

const RADIUS_ROLE: readonly TokenRole[] = ['radius']

const SIZE_ROLE: readonly TokenRole[] = ['size']

const BORDER_ROLE: readonly TokenRole[] = ['border']

const SHADOW_ROLE: readonly TokenRole[] = ['shadow']

export const readRoles = (property: string): readonly TokenRole[] => [
  ...(SPACING_PROPERTY.test(property) ? SPACING_ROLE : []),
  ...(COLOUR_PROPERTY.test(property) ? COLOUR_ROLE : []),
  ...(FONT_SIZE_PROPERTY.test(property) ? FONT_SIZE_ROLE : []),
  ...(LINE_HEIGHT_PROPERTY.test(property) ? LINE_HEIGHT_ROLE : []),
  ...(LETTER_SPACING_PROPERTY.test(property) ? LETTER_SPACING_ROLE : []),
  ...(RADIUS_PROPERTY.test(property) ? RADIUS_ROLE : []),
  ...(SIZE_PROPERTY.test(property) ? SIZE_ROLE : []),
  ...(BORDER_WIDTH_PROPERTY.test(property) ? BORDER_ROLE : []),
  ...(SHADOW_PROPERTY.test(property) ? SHADOW_ROLE : []),
]
