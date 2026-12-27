import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Delta} from '../../src/model/check.js'
import type {Edge} from '../../src/model/edge.js'
import type {Revision} from '../../src/model/mapping.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {findingWrites} from '../../src/store/findings.js'
import {groupedByCause, placedAtTheNode, readEveryReading} from '../../src/tools/departures.js'
import type {Looked, SourcedTarget} from '../../src/tools/schemas.js'

describe('a statement is named by what the design states and says where it could not be placed', () => {
  const ROUTE = '/pricing'

  const REVISION: Revision = '9'

  const REGION = '2547:18348'

  const DESIGN = '408:1243'

  const PAGE = '18'

  const INTERVAL: WidthRun = {from: 360, to: 1920, fromEdge: 'range', toEdge: 'range'}

  const WIDTH = 1440

  const FILED = {target: 1, revision: 9, region: REGION, at: 1_700_000_000}

  const TOOK_NO_SHOT: Looked = {
    page: null,
    design: null,
    compared: null,
    differences: [],
    unattributed: [],
    pairs: [],
    sides: [],
    unweighed: [],
    unread: [{level: 'shot', at: null, reason: 'the page door refused the shot'}],
  }

  const pair: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: DESIGN},
    right: {model: 'dom', key: PAGE},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  }

  const says = (design: string, renders: string): Hint => ({
    kind: 'text',
    target: {model: 'dom', key: PAGE},
    design: {model: 'fom', key: DESIGN},
    says: design,
    renders,
    difference: 'different-words',
  })

  const scored = (hint: Hint, observed: string): Delta => ({
    pair,
    address: {names: 'node', node: {model: 'dom', key: PAGE}},
    hint,
    stands: 'confident',
    honoured: 'violated',
    observed,
    commonRegion: {model: 'fom', key: DESIGN},
    expectedByChance: 0.25,
  })

  const readNames = (hint: Hint, observed: string): {readonly statement: string; readonly cause: string} => {
    const readings = readEveryReading({
      route: ROUTE,
      revision: REVISION,
      region: REGION,
      intervals: [{interval: INTERVAL, width: WIDTH, hints: [hint], deltas: [scored(hint, observed)]}],
      pairs: [pair],
      named: [],
      places: [],
      pixels: TOOK_NO_SHOT,
      dom: null,
    })
    const [row] = findingWrites({filed: FILED, readings: groupedByCause(readings)}).rows
    if (row === undefined) throw new Error('the check read a statement and wrote no row for it')
    return {statement: row.statement, cause: row.cause}
  }

  it('keeps the name of an unchanged statement when the page renders something else against it, renames it when the design states something else, and says why a finding carries no place', () => {
    const submitted = readNames(says('Save', 'Submit'), 'Submit')
    const sent = readNames(says('Save', 'Send'), 'Send')
    const kept = readNames(says('Keep', 'Submit'), 'Submit')

    expect(
      sent.statement,
      'the design still states Save and the label is still wrong, so the statement a reader tracks keeps the name it had when the page said Submit',
    ).toBe(submitted.statement)
    expect(
      sent.cause,
      'what the page renders is the reading and not the identity, so the two readings of that one statement stay two causes',
    ).not.toBe(submitted.cause)
    expect(
      kept.statement,
      'a design that states Keep instead of Save is another statement and is named as one',
    ).not.toBe(submitted.statement)

    const places = new Map<string, SourcedTarget>()
    expect(
      placedAtTheNode({target: null, places}),
      'a finding that names no page node says it was never looked up and why, rather than carrying an absent field',
    ).toEqual({placed: 'untargeted', reason: expect.stringContaining('nothing to look a source place up by')})
    expect(
      placedAtTheNode({target: {model: 'dom', key: PAGE}, places}),
      'a finding whose page node no statement names says why no place was sought for it',
    ).toEqual({
      placed: 'unsought',
      target: {model: 'dom', key: PAGE},
      reason: expect.stringContaining('looked none up for it'),
    })
  })
})
