import {z} from 'zod'
import {parseSync} from 'oxc-parser'
import {variableKey} from './mcp-paint.js'
import type {McpTool} from './mcp-server.js'
import type {Unread, UnreadFact} from '../model/tree.js'
import {type McpStyles, readMcpStyles} from './mcp-context.js'

const CODE_TOOL_FACTS: readonly UnreadFact[] = ['text', 'fills', 'autoLayout']

export const CONTEXT_CALL: McpTool = 'get_design_context'

export const DEFS_CALL: McpTool = 'get_variable_defs'

export const METADATA_CALL: McpTool = 'get_metadata'

export const STRUCTURE_ALONE = 'so the design was read from get_metadata and get_variable_defs alone'

const BESIDE_WHAT_PARSED =
  'so what this design states was read from the get_design_context answers that did parse, beside get_metadata and get_variable_defs, and only a fact the answer named here alone carries went unread'

const sayUnreadable = (readFrom: string): string => `get_design_context answered with no content at all, ${readFrom}`

const sayUnshaped = (shape: string, readFrom: string): string =>
  `get_design_context answered a <${shape}> tree, which this design source reads as structure and not as the code it asks that call for, ${readFrom}`

const sayUnparsed = (detail: string, readFrom: string): string =>
  `get_design_context answered code the parser refused, ${readFrom}; the first thing it refused is: ${detail}`

export const unreadBy = (designSource: string, call: McpTool) => ({
  facts: [...CODE_TOOL_FACTS],
  designSource,
  call,
})

const UNEXPANDED_FACTS: readonly UnreadFact[] = ['children']

export const THE_PARTS_ARE_A_CALL_AWAY = `${METADATA_CALL} states a component instance as a self-closing node and names none of its parts, and the same call asked with that node's own id answers them, so a node named here states where it is laid out and nothing about what is drawn inside it`

export const unexpandedNodes = (input: {
  readonly designSource: string
  readonly nodes: readonly string[]
  readonly reason: string
}): Unread => ({
  facts: [...UNEXPANDED_FACTS],
  how: 'unspoken',
  designSource: input.designSource,
  call: METADATA_CALL,
  nodes: [...input.nodes],
  reason: input.reason,
})

const DefsSchema = z.record(z.string(), z.string())

const XML_ANSWER = '<'

const CODE_FILE = 'design-context.tsx'

const NOTHING_STYLED = 0

const parsedJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const OPENS_AN_OBJECT = '{'

const CLOSES_AN_OBJECT = '}'

const NOT_FOUND = -1

const PAST_THE_BRACE = 1

const objectAlone = (raw: string): unknown => {
  const opens = raw.indexOf(OPENS_AN_OBJECT)
  const closes = raw.lastIndexOf(CLOSES_AN_OBJECT)
  if (opens === NOT_FOUND || closes < opens) return null
  return parsedJson(raw.slice(opens, closes + PAST_THE_BRACE))
}

const definedTable = (raw: string): Readonly<Record<string, string>> | null =>
  DefsSchema.safeParse(parsedJson(raw)).data ?? DefsSchema.safeParse(objectAlone(raw)).data ?? null

export const spelling = (defs: readonly string[]): Readonly<Record<string, string>> =>
  Object.fromEntries(
    defs.flatMap((text) => {
      const table = definedTable(text)
      return table === null ? [] : Object.keys(table).map((name) => [variableKey(name), name] as const)
    }),
  )

export const statesATable = (raw: string): boolean => definedTable(raw) !== null

const NodesDocumentSchema = z.object({nodes: z.record(z.string(), z.unknown())})

export const statesANodesDocument = (raw: string): boolean => NodesDocumentSchema.safeParse(parsedJson(raw)).success

const SPELLED_AFTER_THE_CODE = /(?:^|[\s,:])(?<name>[A-Za-z0-9][^\s:,]*(?: [^\s:,]+)*):\s*Font\(/gu

export const namesInTheProse = (code: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    [...code.matchAll(SPELLED_AFTER_THE_CODE)].flatMap((found) => {
      const name = found.groups?.name
      return name === undefined ? [] : [[variableKey(name), name] as const]
    }),
  )

type Styled =
  | {readonly read: 'styles'; readonly styles: Readonly<Record<string, McpStyles>>}
  | {readonly read: 'nothing'}
  | {readonly read: 'shape'; readonly shape: string}
  | {readonly read: 'unparsed'; readonly detail: string}

const OPENING_TAG = /^<\s*(?<tag>[^\s/>]+)/u

const UNNAMED_SHAPE = 'tree whose opening tag it could not name'

const readShapeName = (code: string): string => OPENING_TAG.exec(code.trimStart())?.groups?.tag ?? UNNAMED_SHAPE

const parsedCode = (code: string) => parseSync(CODE_FILE, code, {sourceType: 'module', lang: 'tsx'})

const styledByModule = (code: string): Styled | null => {
  const parsed = parsedCode(code)
  return parsed.errors[0] === undefined ? {read: 'styles', styles: readMcpStyles(parsed.program, code)} : null
}

const styledBeforeTheProse = (code: string): Styled | null => {
  const refused = parsedCode(code).errors[0]?.labels[0]?.start
  if (refused === undefined) return null
  const module = styledByModule(code.slice(0, refused))
  if (module === null || module.read !== 'styles') return null
  return Object.keys(module.styles).length === NOTHING_STYLED ? null : module
}

const styledBy = (code: string): Styled => {
  if (code.trim() === '') return {read: 'nothing'}
  if (code.trimStart().startsWith(XML_ANSWER)) return {read: 'shape', shape: readShapeName(code)}
  const whole = styledByModule(code) ?? styledBeforeTheProse(code)
  if (whole !== null) return whole
  const detail = parsedCode(code).errors[0]?.message
  return detail === undefined ? {read: 'nothing'} : {read: 'unparsed', detail}
}

const nothingItCouldRead = (
  styled: Exclude<Styled, {read: 'styles'}>,
  designSource: string,
  readFrom: string,
): Unread => {
  const said = unreadBy(designSource, CONTEXT_CALL)
  if (styled.read === 'nothing') return {...said, how: 'unreadable', reason: sayUnreadable(readFrom)}
  if (styled.read === 'shape')
    return {...said, how: 'unshaped', shape: styled.shape, reason: sayUnshaped(styled.shape, readFrom)}
  return {...said, how: 'unparsed', detail: styled.detail, reason: sayUnparsed(styled.detail, readFrom)}
}

export type Coded = {
  readonly styles: Readonly<Record<string, McpStyles>> | null
  readonly unread: readonly Unread[]
}

const NOTHING_ANSWERED = 0

const mergedStyles = (styled: readonly Readonly<Record<string, McpStyles>>[]): Readonly<Record<string, McpStyles>> =>
  styled.reduce<Record<string, McpStyles>>((held, one) => ({...held, ...one}), {})

export const readCodedStyles = (answers: readonly string[], designSource: string): Coded => {
  const answered = answers.map((code) => styledBy(code))
  const styled = answered.flatMap((one) => (one.read === 'styles' ? [one.styles] : []))
  const nothingParsed = styled.length === NOTHING_ANSWERED
  const readFrom = nothingParsed ? STRUCTURE_ALONE : BESIDE_WHAT_PARSED
  return {
    styles: nothingParsed ? null : mergedStyles(styled),
    unread: answered.flatMap((one) => (one.read === 'styles' ? [] : [nothingItCouldRead(one, designSource, readFrom)])),
  }
}
