import type {AnyNode, CssomNode} from './nodes.js'
import {paintProperty, readComponents, type Color, type Components, type FomPaint, type Surface} from './paint.js'

const readSolid = (paints: readonly FomPaint[]): Color | null => {
  for (const paint of paints) if (paint.layer === 'solid') return paint.color
  return null
}

export type DesignFill = {readonly color: Components; readonly surface: Surface; readonly variable: string | null}

export const readSolidComponents = (paints: readonly FomPaint[]): Components | null => {
  const solid = readSolid(paints)
  return solid === null ? null : readComponents(solid)
}

export const readSolidBinding = (paints: readonly FomPaint[]): string | null => readSolid(paints)?.token ?? null

export const readDesignFill = (node: AnyNode): DesignFill | null => {
  if (!('fills' in node)) return null
  const solid = readSolid(node.fills)
  if (solid === null) return null
  return {
    color: readComponents(solid),
    surface: node.text === null ? 'flat' : 'text-or-edge',
    variable: solid.token,
  }
}

export const readPageFill = (styles: CssomNode | undefined, surface: Surface): string | null =>
  styles?.properties[paintProperty(surface)] ?? null
