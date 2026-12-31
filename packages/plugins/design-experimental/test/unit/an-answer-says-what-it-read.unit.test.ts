import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Ref} from '../../src/model/ref.js'
import type {Edge} from '../../src/model/edge.js'
import {rowsOfMapping} from '../../src/store/rows.js'
import {DOCUMENT_SOURCES} from '../../src/model/tree.js'
import {MEASURED_BAND} from '../../src/pairing/tolerances.js'
import {bandStabiliser} from '../../src/pairing/stabiliser.js'
import {readCodedStyles, STRUCTURE_ALONE} from '../../src/figma/mcp-code.js'
import {edgeStanding, readUnpaired, reviveMapping} from '../../src/model/mapping.js'

describe('an answer whose code parses and whose prose does not', () => {
  const code = `export const AccountMenu = () => (
  <div id="node-3678:6033" className="flex flex-col gap-2">
    <p id="node-3678:6034" className="text-sm">Sign out</p>
  </div>
)
`
  const readTheRest = 'so what this design states was read from the get_design_context answers that did parse'
  const prose = `This frame uses the Inter type family. Body Small: Font(family: "Inter", style: Regular, size: 14, weight: 400)
The log-out icon is exported as an asset, so it is not written out as code.`

  it('says the code it read was read, and keeps the structure-alone sentence for an answer that carried nothing else', () => {
    const coded = readCodedStyles([code, prose], DOCUMENT_SOURCES.agent)

    expect(
      Object.keys(coded.styles ?? {}),
      'the className tree of the answer that parsed is read, and it is the only source of the node sets the counts beside this entry name',
    ).toEqual(['3678:6033', '3678:6034'])
    expect(coded.unread, 'the prose the parser refused is one entry and the code answer is none').toHaveLength(1)
    expect(coded.unread[0], 'and the entry names what the parser refused first, in its own words').toMatchObject({
      how: 'unparsed',
      detail: 'Expected a semicolon or an implicit semicolon after a statement, but found none',
    })
    expect(
      coded.unread[0]?.reason,
      'a reader told the code went unread re-sends the document or distrusts every styling fact in the answer, and both are wrong where another answer of the same call parsed',
    ).not.toContain(STRUCTURE_ALONE)
    expect(coded.unread[0]?.reason, 'so the entry says which answers were read instead').toContain(readTheRest)

    const proseAlone = readCodedStyles([prose], DOCUMENT_SOURCES.agent)

    expect(proseAlone.styles, 'an answer that is prose alone leaves the call with no code it could read').toBeNull()
    expect(
      proseAlone.unread[0]?.reason,
      'and there the design really was read from get_metadata and get_variable_defs alone, which is the sentence this entry keeps',
    ).toContain(STRUCTURE_ALONE)
  })
})

describe('a design node whose page element a cover carried onto its parent', () => {
  const CHILD: Ref = {model: 'fom', key: 'I3528:901;2425:2564'}
  const PARENT: Ref = {model: 'fom', key: '3528:901'}
  const ICON: Ref = {model: 'dom', key: '/body/svg'}
  const DRAWN: Ref = {model: 'dom', key: '/body/svg/0'}

  const held: Edge = {
    kind: 'fom-dom',
    left: CHILD,
    right: DRAWN,
    relation: 'equivalent',
    reason: {by: 'residue', ballots: [{candidate: DRAWN, score: {total: 2.6, terms: {}}, chosen: true}]},
    confidence: 0.94,
    margin: 0.43,
    moved: null,
  }

  const anchor: Edge = {
    kind: 'fom-dom',
    left: PARENT,
    right: ICON,
    relation: 'contains',
    reason: {by: 'residue', ballots: []},
    confidence: 0.97,
    margin: 0.57,
    moved: null,
    cover: {id: 'fom:3528:901', level: 0},
  }

  const carried: Edge = {
    ...anchor,
    right: DRAWN,
    reason: {by: 'carried', from: PARENT},
    confidence: 0.83,
    margin: 1,
    cover: {id: 'fom:3528:901', level: 1},
  }

  it('stands as an orphan beside the pair it lost, so a reader finds why it holds no seat', async () => {
    const previous = reviveMapping({
      edges: [held],
      standings: [{at: edgeStanding(held), standing: {state: 'matched', edge: held, runs: 2}}],
      revision: 'r1116',
      fingerprints: null,
    })
    const settled = await Effect.runPromise(
      bandStabiliser({
        kind: 'fom-dom',
        fresh: [anchor, carried],
        refused: [
          {
            node: CHILD,
            tried: [{candidate: DRAWN, score: {total: 2.6, terms: {}}, chosen: false}],
            unseparated: null,
            why: 'contested',
            contestedBy: [{candidateKey: DRAWN.key, leftKey: PARENT.key, reason: 'carried'}],
          },
        ],
        previous,
        band: MEASURED_BAND,
        revision: 'r1117',
        inverts: () => null,
      }),
    )

    expect(
      settled.at({kind: 'fom-dom', left: CHILD, right: null}),
      'the cover seated the parent on the element this node states, so the node was refused this run and the refusal is a standing of its own rather than a silence a lost pair swallows',
    ).toMatchObject({state: 'orphan', why: 'contested', contestedBy: [{leftKey: PARENT.key}]})
    expect(
      readUnpaired(settled).map((ref) => ref.key),
      'and the node is still charged to the page once and not twice, because a seat is what it lacks either way',
    ).toEqual([CHILD.key])

    const rows = rowsOfMapping(settled, {project: 'site', route: '/', design: {file: 'design', node: 'frame'}})
    const refusal = rows.find((row) => row.leftKey === CHILD.key && row.state === 'orphan')

    expect(
      refusal,
      'so a reader asking the edges for an orphan over this region finds the row, with the ballots the solve cast on it',
    ).toMatchObject({refusedWhy: 'contested', rightKey: null, ballots: [{candidate: DRAWN}]})
    expect(
      rows.filter((row) => row.leftKey === CHILD.key).map((row) => row.state),
      'beside the lost pair, which answers what it used to hold and never why it holds nothing now',
    ).toEqual(['lost', 'orphan'])
  })
})
