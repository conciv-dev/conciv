import type {ColorValue, Surface} from '../check/color-scorer.js'
import type {CssomNode, AnyNode} from '../model/nodes.js'
import {CHANNEL_MAX, type Color, type FomPaint} from '../model/paint.js'

const asComponents = (color: Color): ColorValue => ({
  r: color.r / CHANNEL_MAX,
  g: color.g / CHANNEL_MAX,
  b: color.b / CHANNEL_MAX,
  a: color.a,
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

export const readPageFill = (styles: CssomNode | undefined, surface: Surface): ColorValue | null => {
  if (styles === undefined) return null
  return styles.properties[surface === 'flat' ? 'background-color' : 'color'] ?? null
}
