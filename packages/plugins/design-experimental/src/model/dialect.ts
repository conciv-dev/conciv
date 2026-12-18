import type {Ch, Percent, Ratio, Relation, Token} from '../hints/amount.js'

export type AuthoredForm = string

export type TokenEntry = Token

export type Dialect = {
  readonly tokens: readonly TokenEntry[]
  readonly authored: (token: string) => AuthoredForm | null
  readonly containerQueries: boolean
}

export type DesignValue = {readonly property: string; readonly px: number}

export type IntrinsicValue = Relation | Ratio | Percent | Ch

export type Resolved =
  | {readonly tier: 'token'; readonly token: string; readonly authored: AuthoredForm}
  | {readonly tier: 'intrinsic'; readonly value: IntrinsicValue}
  | {readonly tier: 'escape'; readonly px: number; readonly why: string}
