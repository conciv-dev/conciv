import {framed} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import type {FomNode} from '../../src/model/nodes.js'
import {readDeclared} from '../../src/tools/declared.js'
import {readOverclaimed} from '../../src/tools/overclaimed.js'
import {EVERY_WIDTH, governFrames} from '../../src/pairing/governs.js'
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

  const drawnAt = (key: string, width: number): Tree<FomNode> => {
    const root = framed({key, kind: 'frame', box: {...BOX, w: width}, text: null, children: []})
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
      {design: LANDING, band: EVERY_WIDTH, mapping: mapped([landingSeat, landingOpening, twiceInOneDesign])},
      {design: NAVBAR, band: EVERY_WIDTH, mapping: mapped([navbarSeat, navbarOpening])},
    ])

    expect(
      overclaimed.map((row) => ({at: row.at.key, by: row.by.map((one) => `${one.frame.node}:${one.design}`)})),
      'an element and an opening both designs seat on are each one row naming every claimant, and the design that seated two of its own nodes on one element is named there rather than counted as a contest of its own',
    ).toEqual([
      {at: '/nav', by: ['2570:1747:nav', '2570:1747:badge', '1:8:root']},
      {at: OPENING, by: ['2570:1747:nav', '1:8:root']},
    ])

    expect(
      readOverclaimed([{design: LANDING, band: EVERY_WIDTH, mapping: mapped([landingSeat, twiceInOneDesign])}]),
      'one design seating two of its own nodes on one element is a node-shared refusal of that design and no contest between designs',
    ).toEqual([])

    expect(
      readOverclaimed([
        {design: LANDING, band: EVERY_WIDTH, mapping: mapped([landingSeat])},
        {design: NAVBAR, band: EVERY_WIDTH, mapping: null},
      ]),
      'a design the store holds no pairing for claims nothing, so nothing it never seated reads as a double claim',
    ).toEqual([])
  })

  it('reads a page element two frames of one responsive design seat a node on as one design read at two widths, and the same element two designs drawn at one width seat on as the contest it is', () => {
    const DESKTOP = {file: LANDING.file, node: '3678:1277'}
    const MOBILE = {file: LANDING.file, node: '3678:1276'}
    const WIDE = 1440
    const NARROW = 375
    const ARTICLE = {model: 'dom', key: '/body/main/article'} as const

    const responsive = governFrames({
      frames: [
        {design: MOBILE, tree: drawnAt(MOBILE.node, NARROW)},
        {design: DESKTOP, tree: drawnAt(DESKTOP.node, WIDE)},
      ],
      readings: [],
    }).governed

    expect(
      responsive.map((one) => one.band),
      'each frame of a responsive pair governs the band from its own width up to the next frame, so the two meet nowhere',
    ).toEqual([
      {from: NARROW, to: WIDE - 1},
      {from: WIDE, to: null},
    ])

    expect(
      readOverclaimed(
        responsive.map((one) => ({
          design: one.frame.design,
          band: one.band,
          mapping: mapped([seat({design: one.frame.design.node, right: ARTICLE})]),
        })),
      ),
      'two frames of one design drawn at two widths both seat on the element, and neither claims it at a width the other governs, so the answer claims no contest',
    ).toEqual([])

    const atOneWidth = governFrames({
      frames: [
        {design: LANDING, tree: drawnAt(LANDING.node, WIDE)},
        {design: NAVBAR, tree: drawnAt(NAVBAR.node, WIDE)},
      ],
      readings: [],
    }).governed

    expect(
      readOverclaimed(
        atOneWidth.map((one) => ({
          design: one.frame.design,
          band: one.band,
          mapping: mapped([seat({design: one.frame.design.node, right: ARTICLE})]),
        })),
      ).map((row) => ({at: row.at.key, by: row.by.map((one) => one.frame.node)})),
      'two designs drawn at one width both govern it, so the element they both seat on is named with both of them',
    ).toEqual([{at: ARTICLE.key, by: [LANDING.node, NAVBAR.node]}])
  })
})
