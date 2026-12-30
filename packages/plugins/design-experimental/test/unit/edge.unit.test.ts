import {describe, expect, it} from 'vitest'
import {RefSchema} from '../../src/model/ref.js'
import {EdgeRowSchema} from '../../src/model/row.js'
import {EdgeKindSchema, edgeModels, EdgeSchema} from '../../src/model/edge.js'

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
      relation: 'equivalent',
      reason: {by: 'stamp'},
      confidence: 1,
      margin: 1,
      moved: null,
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, left: {model: 'fom', key: 'a'}}).success).toBe(true)
  })

  it('refuses an exact kind that is neither certain nor stamped', () => {
    const edge = {
      kind: 'dom-cssom',
      left: {model: 'dom', key: 'a'},
      right: {model: 'cssom', key: 'b'},
      relation: 'equivalent',
      reason: {by: 'cascade'},
      confidence: 1,
      margin: 1,
      moved: {from: {model: 'cssom', key: 'c'}, why: {by: 'cascade'}},
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(true)
    expect(EdgeSchema.safeParse({...edge, confidence: 0.9}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, margin: 0.4}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, reason: {by: 'name', term: 'logo'}}).success).toBe(false)
  })

  it('refuses a cover that calls itself an equivalence, a row that names half of one, and a refusal that names no test or holds half its reading', () => {
    const edge = {
      kind: 'dom-dom',
      left: {model: 'dom', key: 'span2'},
      right: {model: 'dom', key: 'span1'},
      relation: 'part-of',
      reason: {by: 'declared'},
      confidence: 1,
      margin: 1,
      moved: null,
      cover: {id: 'dom:span1', level: 1},
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(true)
    expect(EdgeSchema.safeParse({...edge, relation: 'equivalent'}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, relation: 'equivalent', cover: undefined}).success).toBe(true)
    expect(EdgeSchema.safeParse({...edge, cover: {id: 'dom:span1', level: -1}}).success).toBe(false)
    expect(EdgeSchema.safeParse({...edge, cover: {id: '', level: 1}}).success).toBe(false)

    const row = {
      kind: 'dom-dom',
      leftObject: 'o1',
      rightObject: 'o2',
      leftKey: 'span2',
      rightKey: 'span1',
      state: 'matched',
      runs: 1,
      missing: 0,
      relation: 'part-of',
      confidence: 1,
      margin: 1,
      reason: 'declared',
      reasonDetail: null,
      movedFrom: null,
      movedWhy: null,
      coverId: 'dom:span1',
      coverLevel: 1,
      refusedTests: null,
      refusedConfidence: null,
      refusedMargin: null,
      refusedWhy: null,
    }
    expect(EdgeRowSchema.safeParse(row).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...row, coverLevel: null}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...row, coverId: null}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...row, coverId: null, coverLevel: null}).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...row, relation: 'equivalent'}).success).toBe(false)

    const refused = {
      kind: 'fom-src',
      leftObject: 'o3',
      rightObject: null,
      leftKey: 'Hero',
      rightKey: null,
      state: 'orphan',
      runs: 0,
      missing: 0,
      relation: null,
      confidence: null,
      margin: null,
      movedFrom: null,
      movedWhy: null,
      coverId: null,
      coverLevel: null,
      refusedTests: ['confidence', 'margin'],
      refusedConfidence: 0.21,
      refusedMargin: 0.04,
      refusedWhy: 'crowded',
    }
    expect(EdgeRowSchema.safeParse(refused).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...refused, reason: 'vote'}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, reasonDetail: null}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, reasonDetail: {eccentricity: 0}}).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...row, reason: undefined}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, refusedWhy: null}).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...refused, refusedWhy: 'because'}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...row, refusedWhy: 'unbuilt'}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, refusedTests: ['confidence']}).success).toBe(true)
    expect(EdgeRowSchema.safeParse({...refused, refusedTests: []}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, refusedTests: ['nearness']}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, refusedConfidence: null}).success).toBe(false)
    expect(EdgeRowSchema.safeParse({...refused, refusedMargin: null}).success).toBe(false)
    expect(
      EdgeRowSchema.safeParse({...refused, refusedTests: null, refusedConfidence: null, refusedMargin: null}).success,
    ).toBe(true)
    expect(
      EdgeRowSchema.safeParse({...row, refusedTests: ['confidence'], refusedConfidence: 0.21, refusedMargin: 0.04})
        .success,
    ).toBe(false)
  })

  it('names the two models of every kind', () => {
    expect(edgeModels('dom-cssom')).toEqual(['dom', 'cssom'])
  })
})
