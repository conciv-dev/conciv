import {describe, expect, it} from 'vitest'
import {EdgeKindSchema, EdgeSchema, edgeModels} from '../../src/model/edge.js'
import {RefSchema, type Model} from '../../src/model/ref.js'
import type {Attached, View} from '../../src/model/view.js'

describe('an edge', () => {
  it('refuses a model outside the five', () => {
    expect(RefSchema.safeParse({model: 'aom', key: 'x'}).success).toBe(false)
  })

  it('refuses an empty key', () => {
    expect(RefSchema.safeParse({model: 'fom', key: ''}).success).toBe(false)
  })

  it('refuses a kind outside the closed set', () => {
    expect(EdgeKindSchema.safeParse('cssom-src').success).toBe(false)
  })

  it('refuses sides that contradict the kind', () => {
    const edge = {
      kind: 'fom-com',
      left: {model: 'dom', key: 'a'},
      right: {model: 'com', key: 'b'},
      cardinality: 'one',
      reason: {by: 'stamp'},
      confidence: 1,
      margin: 1,
      pinned: true,
      moved: null,
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, left: {model: 'fom', key: 'a'}}).success).toBe(true)
  })

  it('refuses an exact kind that is neither certain nor stamped, and a pin that still carries a move', () => {
    const edge = {
      kind: 'dom-cssom',
      left: {model: 'dom', key: 'a'},
      right: {model: 'cssom', key: 'b'},
      cardinality: 'one',
      reason: {by: 'cascade'},
      confidence: 1,
      margin: 1,
      pinned: false,
      moved: {from: {model: 'cssom', key: 'c'}, why: {by: 'cascade'}},
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(true)
    expect(EdgeSchema.safeParse({...edge, confidence: 0.9}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, margin: 0.4}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, reason: {by: 'name', term: 'logo'}}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, pinned: true}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, pinned: true, moved: null}).success).toBe(true)
  })

  it('names the two models of every kind', () => {
    expect(edgeModels('dom-cssom')).toEqual(['dom', 'cssom'])
  })

  it('pivots on any model', () => {
    const spine: Model = 'fom'
    const rootAt = (model: Model): Attached => ({
      hash: 'h0',
      ref: {model, key: 'root'},
      fom: [],
      com: [],
      dom: [],
      cssom: [],
      src: [],
      children: [],
    })
    const projection: View = (input) => ({root: rootAt(input.spine), byKey: {}})
    expect(projection({spine, edges: []}).root.ref).toEqual({model: 'fom', key: 'root'})
    expect(projection({spine: 'cssom', edges: []}).byKey).toEqual({})
  })
})
