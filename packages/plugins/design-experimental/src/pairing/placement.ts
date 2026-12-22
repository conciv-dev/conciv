import type {Box} from '../model/geometry.js'
import type {AnyNode} from '../model/nodes.js'
import type {Model} from '../model/ref.js'

export type Family = 'container' | 'text' | 'graphic'

const UNNAMED = ''

export type Placement = {
  readonly box: Box
  readonly text: string
  readonly name: string
  readonly family: Family
  readonly marked: boolean
  readonly leaf: boolean
}

const FOM_FAMILIES: Readonly<Record<string, Family>> = {
  frame: 'container',
  group: 'container',
  instance: 'container',
  component: 'container',
  text: 'text',
  vector: 'graphic',
  image: 'graphic',
}

const readDomFamily = (input: {readonly text: string | null; readonly marked: boolean; readonly leaf: boolean}) => {
  if (input.text !== null && input.text.trim() !== '') return 'text'
  return input.marked && input.leaf ? 'graphic' : 'container'
}

export const readPlacement = (node: AnyNode): Placement | null => {
  if ('kind' in node)
    return {
      box: node.box,
      text: node.text?.content ?? '',
      name: node.name,
      family: FOM_FAMILIES[node.kind] ?? 'container',
      marked: node.kind === 'image' || node.fills.some((fill) => fill.layer === 'image'),
      leaf: node.children.length === 0,
    }
  if ('tag' in node) {
    const marked = node.marks.length > 0
    const leaf = node.children.length === 0
    return {
      box: node.box,
      text: node.text ?? '',
      name: node.tag,
      family: readDomFamily({text: node.text, marked, leaf}),
      marked,
      leaf,
    }
  }
  return null
}

export const hasArea = (placed: {readonly box: Box}) => placed.box.w > 0 && placed.box.h > 0

export const readModel = (node: AnyNode): Model | null => {
  if ('kind' in node) return 'fom'
  if ('tag' in node) return 'dom'
  if ('declarations' in node) return 'cssom'
  if ('component' in node) return 'src'
  return 'com'
}

export const readChildren = (node: AnyNode): readonly AnyNode[] => ('children' in node ? node.children : [])

export const readLabel = (node: AnyNode): string => {
  if ('kind' in node) return node.name
  if ('tag' in node) return node.tag
  if ('declarations' in node) return ''
  if ('component' in node) return node.component ?? UNNAMED
  return node.site
}
