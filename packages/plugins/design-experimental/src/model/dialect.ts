import type {Components} from './paint.js'
import type {Binding} from '../hints/amount.js'
import type {Ch, Percent, Ratio, Relation} from '../hints/amount.js'
import type {Authored, EscapeDeparture, TokenRead} from '../hints/escape.js'

export type AuthoredForm = string

export type TokenScheme = 'light' | 'dark' | 'any'

export type TokenSource = 'parsed' | 'cssom' | 'bundler'

export type TokenRole =
  | 'spacing'
  | 'color'
  | 'font-size'
  | 'line-height'
  | 'letter-spacing'
  | 'radius'
  | 'size'
  | 'border'
  | 'shadow'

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

export type TokenEntry = {
  readonly name: string
  readonly value: string
  readonly scheme: TokenScheme
  readonly condition: string
  readonly roles: readonly TokenRole[]
  readonly source: string
  readonly from: TokenSource
}

export type UtilityEntry = {
  readonly className: string
  readonly property: string
  readonly value: string
  readonly condition: string
  readonly roles: readonly TokenRole[]
  readonly px: number | null
  readonly source: string
}

export type ScaleEntry = {
  readonly name: string
  readonly value: string
  readonly px: number
}

export type Dialect = {
  readonly tokens: readonly TokenEntry[]
  readonly utilities: readonly UtilityEntry[]
  readonly scale: ScaleEntry | null
  readonly authored: (token: string) => AuthoredForm | null
  readonly containerQueries: boolean
}

export type DesignValue =
  | {readonly property: string; readonly px: number}
  | {readonly property: string; readonly text: string}
  | {
      readonly property: string
      readonly color: Components
      readonly renders: string | null
      readonly variable: string | null
    }

export type IntrinsicValue = Relation | Ratio | Percent | Ch

export type UnitDeclaration = {readonly name: string; readonly value: string}

export type Resolved =
  | {readonly tier: 'token'; readonly token: string; readonly authored: AuthoredForm; readonly binds?: Binding}
  | {readonly tier: 'bound'; readonly binds: Binding; readonly why: string}
  | {readonly tier: 'utility'; readonly className: string}
  | {readonly tier: 'utility'; readonly className: string; readonly color: string; readonly deltaE: number}
  | {readonly tier: 'intrinsic'; readonly value: IntrinsicValue}
  | {readonly tier: 'unit'; readonly multiple: number; readonly declaration: UnitDeclaration}
  | {readonly tier: 'fitted'; readonly fittedBase: number; readonly counts: number; readonly scale: ScaleEntry | null}
  | {
      readonly tier: 'escape'
      readonly states: Authored
      readonly built: Authored
      readonly read: TokenRead | null
      readonly departure: EscapeDeparture | null
      readonly why: string
    }
