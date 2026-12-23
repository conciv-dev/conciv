import {z} from 'zod'
import {BACKGROUND_COLOR, readLab, statesTransparent} from '../check/color-scorer.js'
import type {Ancestry} from '../check/text-scorer.js'
import type {CssomNode, DomNode} from '../model/nodes.js'
import {RefSchema} from '../model/ref.js'
import type {Tree} from '../model/tree.js'

export const PaintedBySchema = z.strictObject({
  kind: z.literal('painted-by'),
  target: RefSchema,
  design: RefSchema,
  parent: RefSchema,
  layer: z.number().int().positive(),
})

export type PaintedBy = z.infer<typeof PaintedBySchema>

export type Painter = {readonly key: string; readonly layer: number}

const IMMEDIATE_PARENT = 1

const ONE_LEVEL = 1

export type OwnPaint = 'unread' | 'painted' | 'transparent'

export const readOwnPaint = (style: CssomNode | null): OwnPaint => {
  const own = style?.properties[BACKGROUND_COLOR]
  if (own === undefined) return 'unread'
  if (readLab(own) !== null) return 'painted'
  return statesTransparent(own) ? 'transparent' : 'unread'
}

export const readPainter = (input: {
  readonly dom: DomNode
  readonly parents: Ancestry
  readonly cssom: Tree<CssomNode> | null
}): Painter | null => {
  const climb = (node: DomNode, layer: number): Painter | null => {
    const above = input.parents.get(node.key)
    if (above === undefined) return null
    if (readOwnPaint(input.cssom?.byKey[above.key] ?? null) === 'painted') return {key: above.key, layer}
    return climb(above, layer + ONE_LEVEL)
  }
  return climb(input.dom, IMMEDIATE_PARENT)
}
