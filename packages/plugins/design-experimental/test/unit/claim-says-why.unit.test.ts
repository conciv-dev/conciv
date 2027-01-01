import {framed} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {FomNode} from '../../src/model/nodes.js'
import {stampEdges} from '../../src/identity/trees.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readDeclared} from '../../src/tools/declared.js'
import {planAgainst, planFoms} from '../../src/identity/fom-sites.js'
import {COVER_ANCHOR, COVER_JOINED, type Edge} from '../../src/model/edge.js'
import {edgeStanding, type Mapping, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'

describe('a claim that is not made says which precondition the node failed', () => {
  const HEADER_SITE = 'src/routes/team.tsx:92:9'

  const CARD_SITE = 'src/routes/team.tsx:56:5'

  const BADGE_SITE = 'src/routes/team.tsx:104:9'

  const INNER_SITE = 'src/routes/team.tsx:110:9'

  const WEAK_SITE = 'src/routes/team.tsx:120:9'

  const CROWDED_SITE = 'src/routes/team.tsx:130:9'

  const SHARED_SITE = 'src/routes/team.tsx:140:9'

  const ORDINAL_SITE = 'src/routes/team.tsx:150:9'

  const RIVALLED_SITE = 'src/routes/team.tsx:160:9'

  const ONE_COVER = 'dom:cover'

  const FRAME = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: 'header'}

  const SCORED = 0.99

  const UNDER_THE_FLOOR = 0.5

  const BOX = {x: 0, y: 0, w: 120, h: 40}

  const placed = (input: {
    readonly site: string
    readonly list?: string
    readonly again?: number
    readonly under?: string
  }): string => {
    const listed = input.list === undefined ? '' : `@${input.list}`
    return `${input.under ?? ''}/k${input.site}${listed}${input.again === undefined ? '' : `#${String(input.again)}`}`
  }

  const ordinalRow = (list: string): string =>
    placed({site: ORDINAL_SITE, list: '0', under: placed({site: CARD_SITE, list})})

  const stamp = (input: {
    readonly site: string
    readonly list?: string
    readonly again?: number
    readonly under?: string
  }): PageStamp => ({
    node: placed(input),
    key: `k${input.site}`,
    site: input.site,
    list: input.list ?? null,
    tag: 'div',
    parent: null,
  })

  const stamps = (): readonly PageStamp[] => [
    stamp({site: HEADER_SITE}),
    stamp({site: CARD_SITE, list: 'one'}),
    stamp({site: CARD_SITE, list: 'two'}),
    stamp({site: BADGE_SITE}),
    stamp({site: INNER_SITE}),
    stamp({site: WEAK_SITE}),
    stamp({site: CROWDED_SITE}),
    stamp({site: SHARED_SITE}),
    stamp({site: SHARED_SITE, again: 1}),
    stamp({site: ORDINAL_SITE, list: '0', under: placed({site: CARD_SITE, list: 'one'})}),
    stamp({site: ORDINAL_SITE, list: '0', under: placed({site: CARD_SITE, list: 'two'})}),
    stamp({site: RIVALLED_SITE}),
  ]

  const solved = (input: {
    readonly design: string
    readonly node: string
    readonly relation?: Edge['relation']
    readonly confidence?: number
    readonly level?: number
  }): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.design},
    right: {model: 'dom', key: input.node},
    relation: input.relation ?? 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: input.confidence ?? SCORED,
    margin: 0.7,
    moved: null,
    ...(input.level === undefined ? {} : {cover: {id: ONE_COVER, level: input.level}}),
  })

  const pairs = (): readonly Edge[] => [
    solved({design: 'header', node: placed({site: HEADER_SITE})}),
    solved({design: 'card', node: placed({site: CARD_SITE, list: 'one'})}),
    solved({design: 'card-other', node: placed({site: CARD_SITE, list: 'two'})}),
    solved({design: 'badge', node: placed({site: BADGE_SITE})}),
    solved({design: 'covering', node: placed({site: INNER_SITE}), relation: 'contains', level: COVER_ANCHOR}),
    solved({design: 'inner', node: placed({site: INNER_SITE}), relation: 'part-of', level: COVER_JOINED}),
    solved({design: 'rivalled', node: placed({site: RIVALLED_SITE}), relation: 'related'}),
    solved({design: 'weak', node: placed({site: WEAK_SITE}), confidence: UNDER_THE_FLOOR}),
    solved({design: 'crowded-one', node: placed({site: CROWDED_SITE})}),
    solved({design: 'crowded-other', node: placed({site: CROWDED_SITE})}),
    solved({design: 'shared', node: placed({site: SHARED_SITE})}),
    solved({design: 'shared-again', node: placed({site: SHARED_SITE, again: 1})}),
    solved({design: 'ordinal-one', node: ordinalRow('one')}),
    solved({design: 'ordinal-other', node: ordinalRow('two')}),
    solved({design: 'swallowed', node: '/never-stamped'}),
  ]

  const TENTATIVE: readonly string[] = ['badge']

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: TENTATIVE.includes(edge.left.key)
      ? {state: 'tentative', edge, runs: 1}
      : {state: 'matched', edge, runs: 2},
  })

  const paired = (): Mapping =>
    reviveMapping({
      edges: [...pairs(), ...stampEdges(stamps())],
      standings: pairs().map(standing),
      revision: 'r1',
      fingerprints: null,
    })

  const designed = (): Tree<FomNode> => {
    const root = framed({key: 'header', kind: 'frame', box: BOX, text: null, children: []})
    return {root, byKey: {header: root}}
  }

  it('plans the one unambiguous place, reports every design node it refused with the precondition it failed, never reports a node twice, and refuses that place once a design the call did not name contests it', () => {
    const mapping = paired()
    const plan = planFoms([mapping])

    expect(
      [...plan.planned],
      'a place that renders one element earns a write, a place whose rows are told apart earns one per row, and the design node a cover anchored on an element earns the write for it though the cover joins them as a containment',
    ).toEqual([
      [`k${HEADER_SITE}`, {opening: `k${HEADER_SITE}`, list: null, node: 'header'}],
      [`k${CARD_SITE}@one`, {opening: `k${CARD_SITE}`, list: 'one', node: 'card'}],
      [`k${CARD_SITE}@two`, {opening: `k${CARD_SITE}`, list: 'two', node: 'card-other'}],
      [`k${INNER_SITE}`, {opening: `k${INNER_SITE}`, list: null, node: 'covering'}],
    ])

    const rows = readDeclared({
      claims: [{node: placed({site: HEADER_SITE}), fom: 'header'}],
      frames: [{design: FRAME, tree: designed(), mapping, planned: plan.planned, refused: plan.refused}],
      stamps: stamps(),
    })
    const unclaimed = rows.flatMap((row) => (row.says === 'unclaimed' ? [row] : []))

    expect(
      Object.fromEntries(unclaimed.map((row) => [row.design, row.failed])),
      'every node the pass refused says which precondition refused it, and a key the pass read back that two rows share is refused as that shared key rather than as a place whose rows it could not read',
    ).toEqual({
      badge: 'tentative',
      inner: 'joined-under',
      rivalled: 'crowded',
      weak: 'below-floor',
      'crowded-one': 'node-shared',
      'crowded-other': 'node-shared',
      shared: 'rows-by-order',
      'shared-again': 'rows-by-order',
      'ordinal-one': 'row-shared',
      'ordinal-other': 'row-shared',
      swallowed: 'no-source-place',
    })
    expect(
      unclaimed.map((row) => row.place),
      'a refusal names the opening the id would have been written on, and null where the element has none',
    ).toEqual([
      BADGE_SITE,
      INNER_SITE,
      RIVALLED_SITE,
      WEAK_SITE,
      CROWDED_SITE,
      CROWDED_SITE,
      SHARED_SITE,
      SHARED_SITE,
      ORDINAL_SITE,
      ORDINAL_SITE,
      null,
    ])
    expect(
      unclaimed.every((row) => row.why.length > 0),
      'each one names the step that would close it',
    ).toBe(true)
    expect(
      rows.filter((row) => row.design === 'header').map((row) => row.says),
      'the node that earned its claim is reported as that claim and not also as a refusal',
    ).toEqual(['corroborated'])
    expect(
      new Set(rows.map((row) => row.frame?.node ?? null)),
      'every entry names the frame of the design it was read against',
    ).toEqual(new Set([FRAME.node]))

    const sibling = reviveMapping({
      edges: [solved({design: 'sibling-header', node: placed({site: HEADER_SITE})}), ...stampEdges(stamps())],
      standings: [standing(solved({design: 'sibling-header', node: placed({site: HEADER_SITE})}))],
      revision: 'r2',
      fingerprints: null,
    })
    const folded = planFoms([mapping, sibling])

    expect(
      folded.planned.get(`k${HEADER_SITE}`),
      'a second design naming that place leaves the pass nothing to write',
    ).toBe(undefined)

    const against = planAgainst({mapping, planned: folded.planned})
    const contested = readDeclared({
      claims: [],
      frames: [{design: FRAME, tree: designed(), mapping, planned: against.planned, refused: against.refused}],
      stamps: stamps(),
    })

    const forHeader = contested.filter((row) => row.design === 'header')

    expect(
      forHeader.map((row) => row.says),
      'the design the call named answers for what the pass did, so its node is refused and not silently promised',
    ).toEqual(['unclaimed'])
    expect(
      forHeader.flatMap((row) => (row.says === 'unclaimed' ? [row.failed] : [])),
      'and the refusal is the place it lost to the design the call did not name',
    ).toEqual(['node-shared'])
    expect(
      contested.every((row) => row.frame?.node === FRAME.node),
      'a row of the contest still names the frame the call read',
    ).toBe(true)
  })
})
