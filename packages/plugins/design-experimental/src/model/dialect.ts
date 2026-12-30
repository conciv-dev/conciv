import type {TokenRole} from './roles.js'
import type {Components} from './paint.js'
import type {Binding} from '../hints/amount.js'
import type {Refused} from '../hints/refused.js'
import type {Ch, Percent, Ratio, Relation} from '../hints/amount.js'
import type {Authored, EscapeDeparture, TokenRead} from '../hints/escape.js'

export type AuthoredForm = string

export type TokenScheme = 'light' | 'dark' | 'any'

export type TokenSource = 'parsed' | 'cssom' | 'bundler'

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
  | {readonly tier: 'bound'; readonly binds: Binding; readonly refused: Refused}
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
      readonly refused: Refused
    }
