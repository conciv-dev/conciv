import type {DesignNaming} from './rung.js'
import type {FomNode} from './nodes.js'

export const FILL_SLOT = 'fill'

export const STROKE_SLOT = 'stroke'

export const EFFECT_SLOT = 'effect'

export const TEXT_SLOT = 'text'

export const GRID_SLOT = 'grid'

const FIGMA_PROPERTIES_OF: Readonly<Record<string, readonly string[]>> = {
  'padding-top': ['paddingTop'],
  'padding-right': ['paddingRight'],
  'padding-bottom': ['paddingBottom'],
  'padding-left': ['paddingLeft'],
  'row-gap': ['itemSpacing'],
  'column-gap': ['itemSpacing'],
  gap: ['itemSpacing'],
  'border-radius': ['cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius'],
  'border-top-left-radius': ['topLeftRadius', 'cornerRadius'],
  'border-top-right-radius': ['topRightRadius', 'cornerRadius'],
  'border-bottom-right-radius': ['bottomRightRadius', 'cornerRadius'],
  'border-bottom-left-radius': ['bottomLeftRadius', 'cornerRadius'],
  'border-width': ['strokeWeight', 'strokes'],
  'border-color': ['strokes'],
  'background-color': ['fills'],
  color: ['fills'],
  'font-size': ['fontSize'],
  'font-weight': ['fontWeight'],
  'font-family': ['fontFamily'],
  'line-height': ['lineHeight'],
  'letter-spacing': ['letterSpacing'],
  'box-shadow': ['effects'],
}

const STYLE_SLOT_OF: Readonly<Record<string, string>> = {
  'background-color': FILL_SLOT,
  color: TEXT_SLOT,
  'border-color': STROKE_SLOT,
  'border-width': STROKE_SLOT,
  'box-shadow': EFFECT_SLOT,
  'font-size': TEXT_SLOT,
  'font-weight': TEXT_SLOT,
  'font-family': TEXT_SLOT,
  'line-height': TEXT_SLOT,
  'letter-spacing': TEXT_SLOT,
}

const readFigmaProperties = (property: string): readonly string[] => FIGMA_PROPERTIES_OF[property] ?? [property]

const boundName = (node: FomNode, property: string): string | null => {
  for (const figma of readFigmaProperties(property)) {
    const name = node.variables[figma]
    if (name !== undefined) return name
  }
  return null
}

const styleName = (node: FomNode, property: string): string | null => {
  const slot = STYLE_SLOT_OF[property]
  return slot === undefined ? null : (node.styles?.[slot] ?? null)
}

export const namedByTheDesign = (node: FomNode, property: string): DesignNaming | null => {
  const bound = boundName(node, property)
  if (bound !== null) return {rung: 'variable', name: bound}
  const styled = styleName(node, property)
  return styled === null ? null : {rung: 'style', name: styled}
}

export type RungCount = {
  readonly nodes: number
  readonly binding: number
  readonly styled: number
  readonly bare: number
}

const NONE = 0

const ONE = 1

export const countRungs = (node: FomNode): RungCount => {
  const binds = Object.keys(node.variables).length > NONE
  const styled = Object.keys(node.styles ?? {}).length > NONE
  const own: RungCount = {
    nodes: ONE,
    binding: binds ? ONE : NONE,
    styled: styled ? ONE : NONE,
    bare: binds || styled ? NONE : ONE,
  }
  return node.children.reduce((held, child) => {
    const under = countRungs(child)
    return {
      nodes: held.nodes + under.nodes,
      binding: held.binding + under.binding,
      styled: held.styled + under.styled,
      bare: held.bare + under.bare,
    }
  }, own)
}

export const sayRung = (naming: DesignNaming): string =>
  naming.rung === 'variable' ? `the design binds this to ${naming.name}` : `the design styles this with ${naming.name}`
