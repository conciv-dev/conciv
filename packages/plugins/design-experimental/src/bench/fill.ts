import type {ColorValue, Surface} from '../check/color-scorer.js'
import type {AnyNode} from '../model/nodes.js'
import type {Color, FomPaint} from '../model/paint.js'

export const PROVISIONAL_TEXT_AND_EDGE_DELTA_E2000 = 2.3

const CHANNEL_MAX = 255

const asComponents = (color: Color): ColorValue => ({
  r: color.r / CHANNEL_MAX,
  g: color.g / CHANNEL_MAX,
  b: color.b / CHANNEL_MAX,
})

const readSolid = (paints: readonly FomPaint[]): Color | null => {
  for (const paint of paints) if (paint.layer === 'solid') return paint.color
  return null
}

export type DesignFill = {readonly color: ColorValue; readonly surface: Surface}

export const readDesignFill = (node: AnyNode): DesignFill | null => {
  if (!('fills' in node)) return null
  const solid = readSolid(node.fills)
  return solid === null ? null : {color: asComponents(solid), surface: node.text === null ? 'flat' : 'text-or-edge'}
}

export const readPageFill = (node: AnyNode, surface: Surface): ColorValue | null => {
  if (!('properties' in node)) return null
  return node.properties[surface === 'flat' ? 'background-color' : 'color'] ?? null
}
