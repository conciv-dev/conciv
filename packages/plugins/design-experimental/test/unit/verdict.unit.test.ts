import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Edge} from '../../src/model/edge.js'
import type {Delta} from '../../src/model/check.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Typography} from '../../src/model/typography.js'
import {CheckScorer} from '../../src/services/check-scorer.js'
import {wordsOtherFramesState} from '../../src/check/also-stated.js'
import {readScored, readUnpaired} from '../../src/tools/standings.js'
import {checkScorerLayer, readSuspect} from '../../src/check/check-scorer.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {CheckOutputSchema, GetOutputSchema, type Verdict} from '../../src/tools/schemas.js'

describe('every verdict the tools declare is one a run can reach', () => {
  const UNTYPED: Typography = {
    family: null,
    weight: null,
    size: null,
    lineHeight: null,
    letterSpacing: null,
    italic: null,
    style: null,
    postScript: null,
    capHeight: null,
    baseline: null,
  }

  const pair: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: '408:1243'},
    right: {model: 'dom', key: '18'},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    moved: null,
  }

  const matched: StandingEntry = {at: edgeStanding(pair), standing: {state: 'matched', edge: pair, runs: 1}}

  const orphaned: StandingEntry = {
    at: {kind: 'fom-dom', left: {model: 'fom', key: '408:1244'}, right: null},
    standing: {state: 'orphan', tried: [], unseparated: null, why: 'unscored'},
  }

  const says: Hint = {
    kind: 'text',
    target: pair.right,
    design: pair.left,
    says: 'Save',
    renders: 'Submit',
    difference: 'different-words',
    otherwise: [],
  }

  const framedWords = (key: string, said: string) => {
    const node: FomNode = {
      key,
      fingerprint: null,
      name: said,
      kind: 'text',
      box: {x: 0, y: 0, w: 100, h: 20},
      text: {content: said, typography: UNTYPED, case: 'original', align: null},
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      ink: null,
      variants: {},
      clips: null,
      radius: null,
      children: [],
    }
    const seat: Edge = {...pair, left: {model: 'fom', key}}
    return {
      tree: {root: node, byKey: {[key]: node}},
      mapping: reviveMapping({edges: [seat], standings: [], revision: '8', fingerprints: null}),
    }
  }

  const violated: Delta = {
    pair,
    address: {names: 'node', node: pair.right},
    hint: says,
    stands: 'confident',
    honoured: 'violated',
    observed: 'Submit',
    commonRegion: pair.left,
    expectedByChance: 0.25,
  }

  const escaped = (suspect: 'design' | 'undecided'): Hint => ({
    kind: 'escape',
    target: pair.right,
    design: pair.left,
    property: 'background-color',
    states: {authored: 'nothing-nameable'},
    built: {authored: 'token', token: '--primary'},
    read: {token: '--primary', property: 'background-color', declared: 'var(--primary)'},
    departure: {renders: 'oklch(0.21 0.006 285.885)', suspect},
    refused: {
      reads: 'colour',
      agreement: 'differs',
      states: '#3b82f61a',
      renders: 'oklch(0.21 0.006 285.885)',
      tolerance: 1,
      bound: null,
      rendered: null,
      nearest: null,
      tokens: 0,
      alpha: null,
      unread: null,
    },
  })

  const departed = (hint: Hint): Delta => ({...violated, hint, observed: 'oklch(0.21 0.006 285.885)'})

  const mapping = (standings: readonly StandingEntry[]) =>
    reviveMapping({edges: [pair], standings, revision: '9', fingerprints: null})

  const runs = {
    'not-yet': {mapping: mapping([matched]), complete: true, readings: 0, deltas: []},
    broken: {mapping: mapping([matched]), complete: true, readings: 1, deltas: [violated]},
    disputed: {
      mapping: mapping([matched]),
      complete: true,
      readings: 1,
      deltas: [departed(escaped('design'))],
    },
    unsettled: {mapping: mapping([matched, orphaned]), complete: false, readings: 1, deltas: []},
    done: {mapping: mapping([matched]), complete: true, readings: 1, deltas: []},
  } satisfies Record<Verdict, Parameters<typeof readScored>[0]>

  it('scores a region every departure of which suspects the design apart from one a departure of the page stands in, and leaves a departure that establishes neither side broken, so a page that is right is neither called broken nor called done', () => {
    const scorer = Effect.runSync(Effect.provide(CheckScorer, checkScorerLayer))
    const scored = (deltas: readonly Delta[]) =>
      scorer.verdict(readScored({mapping: mapping([matched]), complete: true, readings: 1, deltas}))

    expect([says, escaped('design'), escaped('undecided')].map(readSuspect)).toEqual(['page', 'design', 'undecided'])
    expect(scored([departed(escaped('design')), departed(escaped('design'))])).toBe('disputed')
    expect(
      scored([departed(escaped('design')), violated]),
      'one departure the page is the suspect side of is a page to fix, however many the design is suspected of beside it',
    ).toBe('broken')
    expect(
      scored([departed(escaped('undecided'))]),
      'which of them is wrong being unestablished is no finding that the design is wrong, so the page is still the side the verdict puts the work on',
    ).toBe('broken')
    expect(
      scored([{...departed(escaped('design')), honoured: 'advisory'}]),
      'a departure answered advisory is no departure at all, so a region holding only one is done rather than disputed',
    ).toBe('done')

    const otherFrame = framedWords('408:9001', 'Submit')
    const alsoStated = wordsOtherFramesState([otherFrame])
    const disagrees: Hint = {...says, otherwise: alsoStated.get(pair.right.key) ?? []}

    expect(
      [...alsoStated],
      'the words another frame of this design states are read off the pairing that frame has at this route, at the element both frames seat a node on',
    ).toEqual([[pair.right.key, ['Submit']]])
    expect(
      readSuspect(disagrees),
      'two frames of one responsive pair stating different words for one element is the design disagreeing with itself, and no page rule satisfies both',
    ).toBe('design')
    expect(scored([{...violated, hint: disagrees}])).toBe('disputed')
    expect(
      readSuspect({...says, otherwise: ['Keep']}),
      'while words no frame states against what the page renders leave the page the side to change',
    ).toBe('page')
  })

  it('reaches each of the five the check and get outputs declare, and declares no sixth', () => {
    const scorer = Effect.runSync(Effect.provide(CheckScorer, checkScorerLayer))
    const reached = Object.entries(runs).map(([asked, run]) => ({asked, verdict: scorer.verdict(readScored(run))}))

    expect(reached).toEqual([
      {asked: 'not-yet', verdict: 'not-yet'},
      {asked: 'broken', verdict: 'broken'},
      {asked: 'disputed', verdict: 'disputed'},
      {asked: 'unsettled', verdict: 'unsettled'},
      {asked: 'done', verdict: 'done'},
    ])
    const tentative: StandingEntry = {at: edgeStanding(pair), standing: {state: 'tentative', edge: pair, runs: 1}}
    const stillOpen = readScored({...runs.done, mapping: mapping([tentative])})
    expect(scorer.verdict(stillOpen)).toBe('unsettled')
    expect(stillOpen.coverage.tentative).toEqual([{design: pair.left, page: pair.right}])
    expect(readScored(runs.unsettled).unrendered).toEqual([orphaned.at.left])
    const measured = readScored({...runs.unsettled, complete: true})
    expect(measured.unrendered).toEqual([])
    expect(measured.coverage.missing).toEqual([orphaned.at.left])
    expect(scorer.verdict(measured)).toBe('unsettled')

    const seated: Edge = {
      ...pair,
      reason: {
        by: 'vote',
        ballots: [
          {
            candidate: pair.right,
            score: {total: 1.526, terms: {structure: 0.5, geometry: 0.278, family: 0.748}},
            chosen: true,
          },
          {candidate: {model: 'dom', key: '19'}, score: {total: 0.696, terms: {geometry: 0.696}}, chosen: false},
        ],
      },
    }
    const outscored = readScored({
      ...runs.done,
      mapping: reviveMapping({
        edges: [seated],
        standings: [{at: edgeStanding(seated), standing: {state: 'matched', edge: seated, runs: 1}}],
        revision: '9',
        fingerprints: null,
      }),
    })
    expect(
      scorer.verdict(outscored),
      'a region whose every standing matched and whose readings all agree is still not done while one design node sits on an element another candidate fits its stated box better than twice as well, because the agreement was read against an element the design may not state at all',
    ).toBe('unsettled')

    const previous: Edge = {...pair, right: {model: 'dom', key: 'old'}}
    const lost: StandingEntry = {at: edgeStanding(previous), standing: {state: 'lost', was: previous, missing: 1}}
    const replaced = readScored({...runs.done, mapping: mapping([lost, matched])})
    expect(replaced.coverage.missing).toEqual([])
    expect(replaced.coverage.lost).toEqual([{design: previous.left, page: previous.right}])
    expect(scorer.verdict(replaced), 'the stabiliser still tracks the lost pair').toBe('unsettled')
    const produced = [...new Set(reached.map((one) => one.verdict))].toSorted()

    expect(CheckOutputSchema.shape.verdict.options.toSorted()).toEqual(produced)
    expect(GetOutputSchema.shape.regions.element.shape.verdict.options.toSorted()).toEqual(produced)
  })
})

describe('what the tools call unpaired', () => {
  const edge = (input: {
    readonly kind: Edge['kind']
    readonly left: string
    readonly right: string
    readonly model: Edge['right']['model']
  }): Edge => ({
    kind: input.kind,
    left: {model: 'fom', key: input.left},
    right: {model: input.model, key: input.right},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    moved: null,
  })
  const held = edge({kind: 'fom-dom', left: '2682:18698', right: 'header/badge', model: 'dom'})
  const away = edge({kind: 'fom-dom', left: '2682:18698', right: 'header', model: 'dom'})
  const gone = edge({kind: 'fom-dom', left: '2547:18051', right: 'card/button', model: 'dom'})
  const placed = edge({kind: 'fom-dom', left: '408:1243', right: '18', model: 'dom'})

  it('drops a node whose pair moved, keeps one whose only standing is lost, keeps an orphan once however many kinds leave it unpaired, and keeps a node unpaired in one kind although another kind pairs it', () => {
    const standings: readonly StandingEntry[] = [
      {at: edgeStanding(held), standing: {state: 'matched', edge: held, runs: 2}},
      {at: edgeStanding(away), standing: {state: 'lost', was: away, missing: 1}},
      {at: edgeStanding(gone), standing: {state: 'lost', was: gone, missing: 1}},
      {
        at: {kind: 'fom-dom', left: {model: 'fom', key: '408:1244'}, right: null},
        standing: {state: 'orphan', tried: [], unseparated: null, why: 'unjoined'},
      },
      {
        at: {kind: 'fom-src', left: {model: 'fom', key: '408:1244'}, right: null},
        standing: {state: 'orphan', tried: [], unseparated: null, why: 'unscored'},
      },
      {
        at: {kind: 'fom-fom', left: {model: 'fom', key: '408:1244'}, right: null},
        standing: {state: 'orphan', tried: [], unseparated: null, why: 'unbuilt'},
      },
      {at: edgeStanding(placed), standing: {state: 'matched', edge: placed, runs: 2}},
      {
        at: {kind: 'fom-src', left: {model: 'fom', key: '408:1243'}, right: null},
        standing: {state: 'orphan', tried: [], unseparated: null, why: 'unscored'},
      },
    ]
    const read = readUnpaired(reviveMapping({edges: [held, placed], standings, revision: '9', fingerprints: null}))

    expect(read.map((ref) => ref.key)).toEqual(['2547:18051', '408:1244', '408:1243'])
  })
})
