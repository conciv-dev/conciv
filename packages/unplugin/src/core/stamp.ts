import MagicString from 'magic-string'
import {parseSync, Visitor} from 'oxc-parser'
import type {ParamPattern} from 'oxc-parser'
import {
  insertAt,
  lineStarts,
  placeAt,
  propsName,
  sourceFile,
  sourceLabel,
  sourceLanguage,
  stampAttribute,
  stampable,
  type Place,
} from './stamp-machine.js'

const NO_BODY = Number.MAX_SAFE_INTEGER

type Enclosing = {readonly props: string | null; readonly from: number}

export type Stamped = {readonly code: string; readonly map: ReturnType<MagicString['generateMap']>}

export function stampSource(input: {
  readonly code: string
  readonly id: string
  readonly cwd: string
  readonly authored: (place: Place) => Place | null
}): Stamped | null {
  const file = sourceFile(input.id)
  const parsed = parseSync(file, input.code, {sourceType: 'module', lang: sourceLanguage(file)})
  if (parsed.errors.length > 0) return null
  const label = sourceLabel(input.id, input.cwd)
  const starts = lineStarts(input.code)
  const magic = new MagicString(input.code)
  const enclosing: Enclosing[] = []
  const enter = (params: readonly ParamPattern[], from: number): void =>
    void enclosing.push({props: propsName(params), from})
  const leave = (): void => void enclosing.pop()
  new Visitor({
    FunctionDeclaration: (node) => enter(node.params, node.body?.start ?? NO_BODY),
    'FunctionDeclaration:exit': leave,
    FunctionExpression: (node) => enter(node.params, node.body?.start ?? NO_BODY),
    'FunctionExpression:exit': leave,
    ArrowFunctionExpression: (node) => enter(node.params, node.body.start),
    'ArrowFunctionExpression:exit': leave,
    JSXOpeningElement: (node) => {
      const owner = enclosing.at(-1)
      if (owner === undefined || node.start < owner.from) return
      if (!stampable(node, owner.props)) return
      const place = placeAt(starts, node.start)
      magic.appendLeft(insertAt(node), stampAttribute(label, input.authored(place) ?? place))
    },
  }).visit(parsed.program)
  if (!magic.hasChanged()) return null
  return {code: magic.toString(), map: magic.generateMap({source: file, file: input.id, includeContent: true})}
}
