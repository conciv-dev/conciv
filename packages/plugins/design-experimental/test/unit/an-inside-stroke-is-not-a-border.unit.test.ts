import {describe, expect, it} from 'vitest'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {readStatedRows, StatedRowSchema} from '../../src/tools/stated.js'

describe('a stated stroke says what draws it, not that a border does', () => {
  const PAINT = {blendMode: 'NORMAL', type: 'SOLID', color: {r: 0.9, g: 0.9, b: 0.9, a: 1}}

  const edged = (id: string, type: string, align: string, weight: number) => ({
    id,
    name: id,
    type,
    absoluteBoundingBox: {x: 0, y: 0, width: 120, height: 40},
    strokes: [PAINT],
    strokeAlign: align,
    strokeWeight: weight,
  })

  const statedRows = () => {
    const document = FigmaNodesDocumentSchema.parse({
      nodes: {
        '1:2': {
          document: {
            id: '1:2',
            name: 'Section',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 600, height: 400},
            children: [
              edged('1:3', 'FRAME', 'INSIDE', 1),
              edged('1:4', 'FRAME', 'CENTER', 2),
              edged('1:5', 'FRAME', 'OUTSIDE', 3),
              edged('1:6', 'VECTOR', 'CENTER', 1.5),
            ],
          },
        },
      },
    })
    const frame = pickFrame(document, '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    const tree = readFomTree(frame, undefined, null)
    const rows = readStatedRows({tree, spoken: {dialect: NO_DIALECT, resolver: ladderResolver}})
    return new Map(rows.map((row) => [row.key, StatedRowSchema.parse(row).stroke]))
  }

  it('answers a ring for an inside stroke, both rings for a centred one and a vector stroke for a vector', () => {
    const strokes = statedRows()

    expect(strokes.get('1:3')).toMatchObject({drawnBy: 'inset-ring', align: 'inside', weight: {px: 1}})
    expect(strokes.get('1:4')).toMatchObject({drawnBy: 'ring-and-inset-ring-of-half-the-weight', align: 'center'})
    expect(strokes.get('1:5')).toMatchObject({drawnBy: 'ring', align: 'outside'})
    expect(strokes.get('1:6')).toMatchObject({drawnBy: 'stroke-width', align: 'center'})

    const inside = strokes.get('1:3')?.weight.named
    if (inside?.names !== 'unnamed' || inside.refused.reads !== 'length')
      throw new Error('the fixture names no project, so the weight is refused')
    expect(inside.refused.roles).toStrictEqual(['border'])
  })
})
