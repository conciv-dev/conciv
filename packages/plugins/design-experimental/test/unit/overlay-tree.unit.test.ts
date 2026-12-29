import {describe, expect, it} from 'vitest'
import type {EdgeFacts, ObservationFacts} from '../../src/model/row.js'
import {overlayNodes} from '../../src/overlay/overlay-nodes-machine.js'
import {overlayTreeIndex, overlayTreeRows, treeOpenedTo} from '../../src/overlay/overlay-tree-machine.js'

describe('the layers tree a reader walks the five models by', () => {
  const WIDTH = 1440

  const seen = (
    model: ObservationFacts['model'],
    key: string,
    name: string,
    parentKey: string | null = null,
  ): ObservationFacts => ({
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
    parentKey,
    name,
    boxX: 0,
    boxY: 0,
    boxW: 100,
    boxH: 40,
    boxless: null,
    text: null,
    fingerprint: 'print:1',
    unitKey: null,
    at: 1,
  })

  const edge = (kind: EdgeFacts['kind'], leftKey: string, rightKey: string): EdgeFacts => ({
    kind,
    leftObject: `object:${leftKey}`,
    rightObject: `object:${rightKey}`,
    leftKey,
    rightKey,
    state: 'matched',
    relation: 'equivalent',
    confidence: 0.9,
    margin: 0.4,
    reason: 'name',
    reasonDetail: null,
    movedFrom: null,
    movedWhy: null,
    coverId: null,
    coverLevel: null,
    refusedTests: null,
    refusedConfidence: null,
    refusedMargin: null,
    refusedWhy: null,
    seq: 1,
    revision: '7',
    at: 1,
    runs: 1,
    missing: 0,
  })

  const EVERY_LAYER = {fom: true, dom: true, cssom: true, com: true, src: true}

  const PAGE = [
    seen('com', 'page', 'body'),
    seen('com', 'page/badge', 'span', 'page'),
    seen('fom', '1:1', 'Badge'),
    seen('dom', 'dom:1', 'span.badge'),
    seen('cssom', 'css:1', 'span.badge'),
    seen('src', 'badge.tsx#Badge', 'Badge'),
  ]

  const PAIRED = [
    edge('com-dom', 'page/badge', 'dom:1'),
    edge('com-src', 'page/badge', 'badge.tsx#Badge'),
    edge('fom-dom', '1:1', 'dom:1'),
    edge('fom-src', '1:1', 'badge.tsx#Badge'),
    edge('dom-cssom', 'dom:1', 'css:1'),
  ]

  const read = (input: {readonly observations: readonly ObservationFacts[]; readonly edges: readonly EdgeFacts[]}) =>
    overlayNodes({
      observations: input.observations,
      edges: input.edges,
      findings: [],
      stated: null,
      positions: null,
      designNode: '1:1',
    })

  const built = read({observations: PAGE, edges: PAIRED})

  it('opens from the component to the design node, the element, what painted it and the source', () => {
    const index = overlayTreeIndex({nodes: built.nodes, layers: EVERY_LAYER})

    const closed = overlayTreeRows({index, expanded: new Set()})
    expect(closed.rows.map((row) => [row.id, row.name, row.children, row.expanded])).toEqual([
      ['com:page', 'body', 1, false],
    ])
    expect(closed.roots).toEqual({fom: 0, dom: 0, cssom: 0, com: 1, src: 0})

    const open = overlayTreeRows({index, expanded: new Set(['com:page', 'com:page/com:page/badge'])})
    expect(open.rows.map((row) => [row.depth, row.reach, row.drawn])).toEqual([
      [0, 'root', 'com:page'],
      [1, 'child', 'com:page/badge'],
      [2, 'design', 'fom:1:1'],
      [2, 'element', 'dom:dom:1'],
      [2, 'source', 'src:badge.tsx#Badge'],
    ])

    const opened = treeOpenedTo({index, expanded: new Set(), drawn: 'cssom:css:1'})
    const reached = overlayTreeRows({index, expanded: opened}).rows
    expect(reached.map((row) => [row.depth, row.reach, row.drawn])).toContainEqual([3, 'element', 'dom:dom:1'])
    expect(reached.map((row) => [row.depth, row.reach, row.drawn])).toContainEqual([4, 'painted', 'cssom:css:1'])

    const painted = reached.find((row) => row.drawn === 'cssom:css:1')
    expect(painted?.id).toBe('com:page/com:page/badge/fom:1:1/dom:dom:1/cssom:css:1')

    const off = overlayTreeRows({
      index: overlayTreeIndex({nodes: built.nodes, layers: {...EVERY_LAYER, cssom: false}}),
      expanded: opened,
    })
    expect(off.rows.some((row) => row.layer === 'cssom')).toBe(false)
    expect(off.rows.some((row) => row.drawn === 'dom:dom:1')).toBe(true)

    const alsoNamed = read({
      observations: [...PAGE, seen('fom', '1:2', 'Badge, hot')],
      edges: [...PAIRED, edge('fom-com', '1:1', 'page/badge'), edge('fom-com', '1:2', 'page/badge')],
    })
    const stated = overlayTreeRows({
      index: overlayTreeIndex({nodes: alsoNamed.nodes, layers: EVERY_LAYER}),
      expanded: new Set(['com:page', 'com:page/com:page/badge']),
    })
    expect(stated.rows.map((row) => [row.depth, row.reach, row.drawn])).toEqual([
      [0, 'root', 'com:page'],
      [1, 'child', 'com:page/badge'],
      [2, 'design', 'fom:1:1'],
      [2, 'design', 'fom:1:2'],
      [2, 'element', 'dom:dom:1'],
      [2, 'source', 'src:badge.tsx#Badge'],
    ])
  })
})
