import type {
  BindingRestElement,
  JSXAttributeItem,
  JSXElementName,
  JSXMemberExpressionObject,
  JSXOpeningElement,
  ParamPattern,
} from 'oxc-parser'

const SOURCE_ATTRIBUTE = 'data-tsd-source'

const FRAGMENT_NAMES: readonly string[] = ['Fragment', 'React.Fragment']

const FIRST_LINE = 1

const FIRST_COLUMN = 1

const NO_ARGUMENTS = 0

export type Place = {readonly line: number; readonly column: number}

const forwardSlashes = (path: string): string => path.replaceAll('\\', '/')

export const sourceFile = (id: string): string => id.split('?')[0] ?? id

export const sourceLanguage = (file: string): 'jsx' | 'tsx' => (file.endsWith('.tsx') ? 'tsx' : 'jsx')

export const sourceLabel = (id: string, cwd: string): string =>
  forwardSlashes(sourceFile(id)).replace(forwardSlashes(cwd), '')

const elementName = (name: JSXElementName | JSXMemberExpressionObject): string => {
  if (name.type === 'JSXIdentifier') return name.name
  if (name.type === 'JSXMemberExpression') return `${elementName(name.object)}.${name.property.name}`
  return `${name.namespace.name}:${name.name.name}`
}

export const propsName = (params: readonly ParamPattern[]): string | null => {
  const first = params[0]
  if (first === undefined) return null
  if (first.type === 'Identifier') return first.name
  if (first.type !== 'ObjectPattern') return null
  const rest = first.properties.find((property): property is BindingRestElement => property.type === 'RestElement')
  return rest?.argument.type === 'Identifier' ? rest.argument.name : null
}

const carriesSource = (attribute: JSXAttributeItem): boolean =>
  attribute.type === 'JSXAttribute' &&
  attribute.name.type === 'JSXIdentifier' &&
  attribute.name.name === SOURCE_ATTRIBUTE

const spreadsProps = (attribute: JSXAttributeItem, props: string | null): boolean =>
  props !== null &&
  attribute.type === 'JSXSpreadAttribute' &&
  attribute.argument.type === 'Identifier' &&
  attribute.argument.name === props

export const stampable = (node: JSXOpeningElement, props: string | null): boolean =>
  !FRAGMENT_NAMES.includes(elementName(node.name)) &&
  !node.attributes.some((attribute) => carriesSource(attribute) || spreadsProps(attribute, props))

export const insertAt = (node: JSXOpeningElement): number =>
  Math.max(node.name.end, node.typeArguments?.end ?? NO_ARGUMENTS, ...node.attributes.map((each) => each.end))

export const lineStarts = (code: string): readonly number[] => [
  0,
  ...[...code.matchAll(/\n/gu)].map((match) => match.index + 1),
]

export const placeAt = (starts: readonly number[], offset: number): Place => {
  const index = starts.findLastIndex((start) => start <= offset)
  return {line: index + FIRST_LINE, column: offset - (starts[index] ?? 0)}
}

export const stampAttribute = (file: string, place: Place): string =>
  ` ${SOURCE_ATTRIBUTE}="${file}:${place.line}:${place.column + FIRST_COLUMN}"`
