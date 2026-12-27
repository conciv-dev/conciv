import {describe, expect, it} from 'vitest'
import {
  StandingSchema,
  StoredMappingSchema,
  edgeStanding,
  persistMapping,
  reviveMapping,
} from '../../src/model/mapping.js'
import type {Edge} from '../../src/model/edge.js'
import type {Ref} from '../../src/model/ref.js'

describe('a persisted mapping', () => {
  const node: Ref = {model: 'fom', key: 'n1'}
  const partner: Ref = {model: 'dom', key: 'e1'}
  const other: Ref = {model: 'dom', key: 'e2'}
  const edge: Edge = {
    kind: 'fom-dom',
    left: node,
    right: partner,
    relation: 'equivalent',
    reason: {by: 'stamp'},
    confidence: 0.9,
    margin: 0.4,
    pinned: false,
    moved: null,
  }
  const wrapper: Edge = {...edge, right: other, relation: 'contains'}

  it('takes only a standing whose state it knows, counted in whole runs, carrying the edge that state implies', () => {
    expect(StandingSchema.safeParse({state: 'matched', edge, runs: 3}).success).toBe(true)
    expect(StandingSchema.safeParse({state: 'pinned', edge, runs: 3}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'matched', edge}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'matched', edge, runs: 1.5}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'lost', was: edge, missing: 2}).success).toBe(true)
    expect(StandingSchema.safeParse({state: 'lost', edge, missing: 2}).success).toBe(false)
  })

  it('holds a standing per edge, so one design node keeps two partners apart, and reads nothing back for an edge it never stood at', () => {
    const stored = StoredMappingSchema.parse({
      edges: [edge, wrapper],
      standings: [
        {at: {kind: 'fom-dom', left: node, right: partner}, standing: {state: 'matched', edge, runs: 3}},
        {at: {kind: 'fom-dom', left: node, right: other}, standing: {state: 'tentative', edge: wrapper, runs: 1}},
      ],
      fingerprints: {},
      revision: 'r7',
    })
    const mapping = reviveMapping(stored)

    expect(mapping.at(edgeStanding(edge))).toEqual({state: 'matched', edge, runs: 3})
    expect(mapping.at(edgeStanding(wrapper))).toEqual({state: 'tentative', edge: wrapper, runs: 1})
    expect(mapping.at({kind: 'fom-dom', left: node, right: {model: 'dom', key: 'e9'}})).toBeNull()
    expect(persistMapping(mapping)).toEqual(stored)
  })
})
