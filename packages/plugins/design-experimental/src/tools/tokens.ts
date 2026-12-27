import {z} from 'zod'
import type {TokenRead} from '../hints/escape.js'
import type {Declaration} from '../model/declaration.js'
import type {CssomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {Unread} from '../model/tree.js'

const TOKEN_FACTS = ['tokens'] as const

const TOKEN_DESIGN_SOURCE = 'the page'

const TOKEN_CALL = 'design-experimental.measure'

export const TokenRowSchema = z.strictObject({
  source: z.enum(['page']),
  kind: z.enum(['declared', 'use']),
  token: z.string().min(1),
  value: z.string().min(1).nullable(),
  unresolved: z.string().min(1).nullable(),
  element: z.string().min(1),
  property: z.string().min(1),
  declared: z.string().min(1),
  sheet: z.string().min(1).nullable(),
  selector: z.string().min(1).nullable(),
  width: z.number().int().nonnegative(),
  taken: z.enum(['live', 'mirrored']),
  declarations: z.number().int().positive(),
})

export type TokenRow = z.infer<typeof TokenRowSchema>

export type ReadAtWidth = {
  readonly width: number
  readonly taken: TokenRow['taken']
  readonly cssom: Tree<CssomNode>
}

export type ReadTokens = {readonly rows: readonly TokenRow[]; readonly unread: readonly Unread[]}

const VARIABLE = /var\(\s*(--[^\s,)]+)/gu

const CUSTOM = '--'

const ONE_DECLARATION = 1

const SEPARATOR = '\u0000'

const NOTHING_UNREAD: readonly Unread[] = []

const NO_ROWS: readonly TokenRow[] = []

const READ_FROM_THE_PAGE = 'page' as const

const UNCARRIED =
  'the reading this answer is a view over carries no resolved value for the custom properties of this element, which is what a reading recorded before they were read answers'

const UNRESOLVED =
  'this element names this property and no declaration the cascade carries to it leaves it with a value, so the page does not have it here and every declaration that reads it renders unresolved'

const unreadTokens = (reason: string): readonly Unread[] => [
  {facts: [...TOKEN_FACTS], designSource: TOKEN_DESIGN_SOURCE, call: TOKEN_CALL, how: 'unreadable', reason},
]

const tokensIn = (value: string): readonly string[] => [
  ...new Set(Array.from(value.matchAll(VARIABLE), (found) => found[1] ?? '')),
]

const insistedOn = (declaration: Declaration): boolean => declaration.important === true

const outranks = (one: Declaration, other: Declaration): boolean => {
  if (insistedOn(one) !== insistedOn(other)) return insistedOn(one)
  const [ids, classes, types] = one.specificity
  const [otherIds, otherClasses, otherTypes] = other.specificity
  if (ids !== otherIds) return ids > otherIds
  if (classes !== otherClasses) return classes > otherClasses
  if (types !== otherTypes) return types > otherTypes
  return one.order >= other.order
}

const cascadedTo = (input: {readonly node: CssomNode; readonly property: string}): Declaration | null =>
  input.node.declarations
    .filter((declaration) => declaration.property === input.property)
    .reduce<Declaration | null>((held, one) => (held === null || outranks(one, held) ? one : held), null)

export const readDeclaredToken = (input: {readonly node: CssomNode; readonly property: string}): TokenRead | null => {
  const winning = cascadedTo(input)
  if (winning === null) return null
  const [token] = tokensIn(winning.value)
  if (token === undefined) return null
  return {token, property: input.property, declared: winning.value.trim()}
}

const rowKey = (row: TokenRow): string =>
  [
    row.source,
    row.kind,
    row.width,
    row.element,
    row.property,
    row.token,
    row.declared,
    row.sheet ?? '',
    row.selector ?? '',
  ].join(SEPARATOR)

const folded = (rows: readonly TokenRow[]): readonly TokenRow[] => {
  const held = new Map<string, TokenRow>()
  for (const row of rows) {
    const key = rowKey(row)
    const before = held.get(key)
    held.set(key, before === undefined ? row : {...before, declarations: before.declarations + ONE_DECLARATION})
  }
  return [...held.values()]
}

const readRow = (input: {
  readonly said: {readonly kind: TokenRow['kind']; readonly token: string; readonly declaration: Declaration}
  readonly at: {readonly node: CssomNode; readonly width: number; readonly taken: TokenRow['taken']}
}): TokenRow => {
  const {said, at} = input
  const {variables} = at.node
  const resolved = variables?.[said.token] ?? null
  return {
    source: READ_FROM_THE_PAGE,
    kind: said.kind,
    token: said.token,
    value: resolved,
    unresolved: resolved !== null ? null : variables === undefined ? UNCARRIED : UNRESOLVED,
    element: at.node.key,
    property: said.declaration.property,
    declared: said.declaration.value.trim() === '' ? said.declaration.property : said.declaration.value.trim(),
    sheet: said.declaration.sheet ?? null,
    selector: said.declaration.selector ?? null,
    width: at.width,
    taken: at.taken,
    declarations: ONE_DECLARATION,
  }
}

const rowsOfNode = (input: {
  readonly node: CssomNode
  readonly at: {readonly width: number; readonly taken: TokenRow['taken']}
}): readonly TokenRow[] => {
  const at = {node: input.node, width: input.at.width, taken: input.at.taken}
  return input.node.declarations.flatMap((declaration) => [
    ...(declaration.property.startsWith(CUSTOM)
      ? [readRow({said: {kind: 'declared', token: declaration.property, declaration}, at})]
      : []),
    ...tokensIn(declaration.value).map((token) => readRow({said: {kind: 'use', token, declaration}, at})),
  ])
}

export const readTokenRows = (input: {readonly measured: readonly ReadAtWidth[]}): readonly TokenRow[] =>
  folded(
    input.measured.flatMap((reading) =>
      Object.values(reading.cssom.byKey).flatMap((node) =>
        rowsOfNode({node, at: {width: reading.width, taken: reading.taken}}),
      ),
    ),
  )

export const readTokensOfReading = (input: {
  readonly measured: readonly ReadAtWidth[]
  readonly unserved: readonly {readonly reason: string}[]
}): ReadTokens => {
  const rows = readTokenRows({measured: input.measured})
  const [refusal] = input.unserved
  if (rows.length > 0) return {rows, unread: NOTHING_UNREAD}
  return {
    rows: NO_ROWS,
    unread:
      refusal === undefined
        ? NOTHING_UNREAD
        : unreadTokens(`the page was not read, so it names nothing here: ${refusal.reason}`),
  }
}
