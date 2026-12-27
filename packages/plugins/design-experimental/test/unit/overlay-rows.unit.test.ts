import {describe, expect, it} from 'vitest'
import type {ObservationFacts} from '../../src/model/row.js'
import {overlayNodes} from '../../src/overlay/overlay-nodes-machine.js'
import {OverlayNodeSchema, type OverlayLayer} from '../../src/overlay/overlay-rpc.js'

describe('the overlay rows the rpc carries', () => {
  const WIDTH = 1440

  const seen = (model: ObservationFacts['model'], key: string): ObservationFacts => ({
    object: `object:${model}:${key}`,
    key,
    model,
    revision: '7',
    observation: 'observation:1',
    width: WIDTH,
    widthFrom: WIDTH,
    widthTo: WIDTH,
    widthFromEdge: 'declared',
    widthToEdge: 'declared',
    parentKey: null,
    name: `${model} node`,
    boxX: 0,
    boxY: 0,
    boxW: 100,
    boxH: 40,
    boxless: null,
    text: 'a line of text',
    fingerprint: 'print:1',
    unitKey: 'unit:1',
    at: 1,
  })

  const readRow = (layer: OverlayLayer) =>
    overlayNodes({
      observations: [seen('fom', 'f1'), seen('dom', 'd1'), seen('cssom', 'c1'), seen('com', 'm1'), seen('src', 's1')],
      edges: [],
      findings: [],
      stated: null,
      positions: null,
      designNode: 'f1',
    }).nodes.find((node) => node.layer === layer)

  const mistagged: {readonly layer: OverlayLayer; readonly wearing: OverlayLayer}[] = [
    {layer: 'fom', wearing: 'dom'},
    {layer: 'dom', wearing: 'cssom'},
    {layer: 'cssom', wearing: 'com'},
    {layer: 'com', wearing: 'fom'},
    {layer: 'src', wearing: 'com'},
  ]

  it.for(mistagged)('carries a $layer row and refuses that row wearing the $wearing tag', ({layer, wearing}) => {
    const row = readRow(layer)

    expect(OverlayNodeSchema.safeParse(row).success).toBe(true)
    expect(OverlayNodeSchema.safeParse({...row, layer: wearing}).success).toBe(false)
  })
})
