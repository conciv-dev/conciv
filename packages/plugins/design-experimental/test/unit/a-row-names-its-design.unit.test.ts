import {framed} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import type {FomNode} from '../../src/model/nodes.js'
import {readDeclared} from '../../src/tools/declared.js'
import {readOverclaimed} from '../../src/tools/overclaimed.js'
import {edgeStanding, type Mapping, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'

describe('a call over several designs', () => {
  const LANDING = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2570:1747'}

  const NAVBAR = {file: 'YEMLsU38sLNpNXfJbUQmmj', node: '1:8'}

  const BOX = {x: 0, y: 0, w: 1440, h: 80}

  const SCORED = 0.99

  const OPENING = 'src/routes/features.tsx:36:7'

  const seat = (input: {
    readonly design: string
    readonly right: Edge['right']
    readonly kind?: Edge['kind']
  }): Edge => ({
    kind: input.kind ?? 'fom-dom',
    left: {model: 'fom', key: input.design},
    right: input.right,
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: SCORED,
    margin: 0.7,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const mapped = (edges: readonly Edge[]): Mapping =>
    reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})

  const stated = (key: string): Tree<FomNode> => {
    const root = framed({key, kind: 'frame', box: BOX, text: null, children: []})
    return {root, byKey: {[key]: root}}
  }

  it('answers one declaration per design that states the claimed key, names no frame only where no design states it, and names an element two designs seat on without picking one of them', () => {
    const landingSeat = seat({design: 'nav', right: {model: 'dom', key: '/nav'}})
    const navbarSeat = seat({design: 'root', right: {model: 'dom', key: '/nav'}})
    const landingOpening = seat({design: 'nav', right: {model: 'src', key: OPENING}, kind: 'fom-src'})
    const navbarOpening = seat({design: 'root', right: {model: 'src', key: OPENING}, kind: 'fom-src'})
    const twiceInOneDesign = seat({design: 'badge', right: {model: 'dom', key: '/nav'}})

    const declared = readDeclared({
      claims: [
        {node: '/nav', fom: 'nav'},
        {node: '/gone', fom: 'deleted'},
      ],
      frames: [
        {
          design: LANDING,
          tree: stated('nav'),
          mapping: mapped([landingSeat]),
          planned: new Map(),
          refused: [],
        },
        {
          design: NAVBAR,
          tree: stated('nav'),
          mapping: mapped([seat({design: 'nav', right: {model: 'dom', key: '/other'}})]),
          planned: new Map(),
          refused: [],
        },
      ],
      stamps: [],
    })

    expect(
      declared.map((row) => ({says: row.says, design: row.design, frame: row.frame?.file ?? null})),
      'a key two designs both state is answered once under each of them, and a key neither states names no frame',
    ).toEqual([
      {says: 'corroborated', design: 'nav', frame: LANDING.file},
      {says: 'contradicted', design: 'nav', frame: NAVBAR.file},
      {says: 'absent', design: 'deleted', frame: null},
    ])

    const overclaimed = readOverclaimed([
      {design: LANDING, mapping: mapped([landingSeat, landingOpening, twiceInOneDesign])},
      {design: NAVBAR, mapping: mapped([navbarSeat, navbarOpening])},
    ])

    expect(
      overclaimed.map((row) => ({at: row.at.key, by: row.by.map((one) => `${one.frame.node}:${one.design}`)})),
      'an element and an opening both designs seat on are each one row naming every claimant, and the design that seated two of its own nodes on one element is named there rather than counted as a contest of its own',
    ).toEqual([
      {at: '/nav', by: ['2570:1747:nav', '2570:1747:badge', '1:8:root']},
      {at: OPENING, by: ['2570:1747:nav', '1:8:root']},
    ])

    expect(
      readOverclaimed([{design: LANDING, mapping: mapped([landingSeat, twiceInOneDesign])}]),
      'one design seating two of its own nodes on one element is a node-shared refusal of that design and no contest between designs',
    ).toEqual([])

    expect(
      readOverclaimed([
        {design: LANDING, mapping: mapped([landingSeat])},
        {design: NAVBAR, mapping: null},
      ]),
      'a design the store holds no pairing for claims nothing, so nothing it never seated reads as a double claim',
    ).toEqual([])
  })
})
