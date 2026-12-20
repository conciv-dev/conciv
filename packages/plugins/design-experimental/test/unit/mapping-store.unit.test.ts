import {describe, expect, it} from 'vitest'
import {StandingSchema, StoredMappingSchema, persistMapping, reviveMapping} from '../../src/model/mapping.js'
import type {Ref} from '../../src/model/ref.js'

describe('a persisted mapping', () => {
  const node: Ref = {model: 'fom', key: 'n1'}
  const absent: Ref = {model: 'fom', key: 'n2'}
  const edge = {
    kind: 'fom-dom',
    left: node,
    right: {model: 'dom', key: 'e1'},
    cardinality: 'one',
    reason: {by: 'stamp'},
    confidence: 0.9,
    margin: 0.4,
    pinned: false,
    moved: null,
  }

  it('takes only a standing whose state it knows, counted in whole runs, carrying the edge that state implies', () => {
    expect(StandingSchema.safeParse({state: 'matched', edge, runs: 3}).success).toBe(true)
    expect(StandingSchema.safeParse({state: 'pinned', edge, runs: 3}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'matched', edge}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'matched', edge, runs: 1.5}).success).toBe(false)
    expect(StandingSchema.safeParse({state: 'lost', was: edge, missing: 2}).success).toBe(true)
    expect(StandingSchema.safeParse({state: 'lost', edge, missing: 2}).success).toBe(false)
  })

  it('writes back every standing it holds, without being told which nodes to look for', () => {
    const stored = StoredMappingSchema.parse({
      edges: [edge],
      standings: [{node, standing: {state: 'matched', edge, runs: 3}}],
      fingerprints: {},
      revision: 7,
    })
    const mapping = reviveMapping(stored)
    expect(mapping.at(node)).toEqual({state: 'matched', edge, runs: 3})
    expect(mapping.at(absent)).toBeNull()
    expect(persistMapping(mapping)).toEqual(stored)
  })
})
