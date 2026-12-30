import {Visitor} from 'oxc-parser'
import type {
  Expression,
  JSXAttribute,
  JSXAttributeValue,
  JSXElement,
  JSXExpressionContainer,
  ObjectPropertyKind,
  Program,
} from 'oxc-parser'

export type McpStyles = {
  readonly classes: readonly string[]
  readonly text: string | null
  readonly backgroundImage: string | null
  readonly draws: boolean
}

const ID_ATTRIBUTES: readonly string[] = ['id', 'data-node-id']

const CLASS_ATTRIBUTE = 'className'

const STYLE_ATTRIBUTE = 'style'

const BACKGROUND_IMAGE = 'backgroundImage'

const DRAWING_TAGS: readonly string[] = ['img', 'svg']

const NODE_PREFIX = 'node-'

const NODE_ID = /^[IT]?\d+[:_-]\d+(?:;\d+[:_-]\d+)*$/u

type Branch = string | null

type Spoken = {readonly branch: Branch; readonly text: string}

const unescaped = (raw: string): string => raw.replaceAll(/\\(?<held>[^\sA-Za-z0-9])/gu, '$<held>')

const nodeKey = (value: string): string | null => {
  const bare = value.startsWith(NODE_PREFIX) ? value.slice(NODE_PREFIX.length) : value
  return NODE_ID.test(bare) ? bare.replaceAll(/[_-]/gu, ':') : null
}

const attributeNamed = (element: JSXElement, name: string): JSXAttribute | undefined =>
  element.openingElement.attributes.find(
    (candidate): candidate is JSXAttribute =>
      candidate.type === 'JSXAttribute' &&
      candidate.name.type === 'JSXIdentifier' &&
      candidate.name.name === name &&
      candidate.value !== null,
  )

type Spoke = (node: JSXAttributeValue | Expression | null, branch: Branch, code: string, found: Spoken[]) => void

const spokenTemplate: Spoke = (node, branch, code, found) => {
  if (node?.type !== 'TemplateLiteral') return
  for (const piece of node.quasis) found.push({branch, text: unescaped(piece.value.raw)})
  for (const piece of node.expressions) spokenIn(piece, branch, code, found)
}

const spokenBranches: Spoke = (node, _branch, code, found) => {
  if (node?.type !== 'ConditionalExpression') return
  const test = code.slice(node.test.start, node.test.end)
  spokenIn(node.consequent, `${test}?`, code, found)
  spokenIn(node.alternate, `${test}:`, code, found)
}

const spokenSides: Spoke = (node, branch, code, found) => {
  if (node?.type !== 'LogicalExpression' && node?.type !== 'BinaryExpression') return
  if (node.left.type !== 'PrivateIdentifier') spokenIn(node.left, branch, code, found)
  spokenIn(node.right, branch, code, found)
}

const spokenHeld: Spoke = (node, branch, code, found) => {
  if (node?.type === 'JSXExpressionContainer' && node.expression.type !== 'JSXEmptyExpression')
    spokenIn(node.expression, branch, code, found)
  if (node?.type === 'TaggedTemplateExpression') spokenIn(node.quasi, branch, code, found)
  if (node?.type === 'ParenthesizedExpression') spokenIn(node.expression, branch, code, found)
}

const spokenIn: Spoke = (node, branch, code, found) => {
  if (node === null) return
  if (node.type === 'Literal') {
    if (typeof node.value === 'string') found.push({branch, text: unescaped(node.value)})
    return
  }
  spokenTemplate(node, branch, code, found)
  spokenBranches(node, branch, code, found)
  spokenSides(node, branch, code, found)
  spokenHeld(node, branch, code, found)
}

const spokenAt = (element: JSXElement, name: string, code: string): readonly Spoken[] => {
  const attribute = attributeNamed(element, name)
  const found: Spoken[] = []
  if (attribute !== undefined) spokenIn(attribute.value, null, code, found)
  return found
}

const carriesANodeOfItsOwn = (element: JSXElement): boolean =>
  ID_ATTRIBUTES.some((name) => attributeNamed(element, name) !== undefined)

const heldInAnExpression = (held: JSXExpressionContainer, code: string): readonly string[] => {
  const found: Spoken[] = []
  spokenIn(held, null, code, found)
  return found.map((one) => one.text)
}

const writtenIn = (element: JSXElement, code: string): string | null => {
  const written = element.children
    .flatMap((child) => {
      if (child.type === 'JSXText') return [child.value]
      if (child.type === 'JSXExpressionContainer') return heldInAnExpression(child, code)
      return child.type === 'JSXElement' && !carriesANodeOfItsOwn(child) ? [writtenIn(child, code) ?? ''] : []
    })
    .map((text) => text.trim())
    .filter((text) => text !== '')
    .join(' ')
  return written === '' ? null : written
}

const namedProperty = (property: ObjectPropertyKind, name: string): Expression | null => {
  if (property.type !== 'Property' || property.computed) return null
  if (property.key.type !== 'Identifier' || property.key.name !== name) return null
  return property.value
}

const writtenAt = (held: Expression): string | null =>
  held.type === 'Literal' && typeof held.value === 'string' ? held.value : null

const styledAt = (element: JSXElement, name: string): string | null => {
  const attribute = attributeNamed(element, STYLE_ATTRIBUTE)
  if (attribute?.value?.type !== 'JSXExpressionContainer') return null
  const held = attribute.value.expression
  if (held.type !== 'ObjectExpression') return null
  for (const property of held.properties) {
    const found = namedProperty(property, name)
    if (found !== null) return writtenAt(found)
  }
  return null
}

const drawsAnAsset = (element: JSXElement): boolean =>
  element.children.some((child) => {
    if (child.type !== 'JSXElement') return false
    const {name} = child.openingElement
    if (name.type === 'JSXIdentifier' && DRAWING_TAGS.includes(name.name)) return true
    return !carriesANodeOfItsOwn(child) && drawsAnAsset(child)
  })

const classesFor = (id: Spoken, classes: readonly Spoken[]): readonly string[] =>
  classes.flatMap((spoken) => (spoken.branch === null || spoken.branch === id.branch ? [spoken.text] : []))

const classWords = (classes: readonly string[]): readonly string[] =>
  classes.flatMap((text) => text.split(/\s+/u)).filter((word) => word !== '')

const styledNodes = (element: JSXElement, code: string, into: Record<string, McpStyles>): void => {
  const ids = ID_ATTRIBUTES.flatMap((name) => spokenAt(element, name, code))
  if (ids.length === 0) return
  const classes = spokenAt(element, CLASS_ATTRIBUTE, code)
  const text = writtenIn(element, code)
  const backgroundImage = styledAt(element, BACKGROUND_IMAGE)
  const draws = drawsAnAsset(element)
  for (const id of ids) {
    const key = nodeKey(id.text)
    if (key !== null) into[key] = {classes: classWords(classesFor(id, classes)), text, backgroundImage, draws}
  }
}

export const readMcpStyles = (program: Program, code: string): Readonly<Record<string, McpStyles>> => {
  const found: Record<string, McpStyles> = {}
  new Visitor({JSXElement: (element) => void styledNodes(element, code, found)}).visit(program)
  return found
}
