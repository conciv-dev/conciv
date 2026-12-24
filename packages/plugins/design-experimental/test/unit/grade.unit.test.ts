import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Delta} from '../../src/model/check.js'
import type {Edge} from '../../src/model/edge.js'
import type {Revision} from '../../src/model/mapping.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {groupedByCause, readDepartures} from '../../src/tools/departures.js'
import type {Looked, PicturesHeld} from '../../src/tools/schemas.js'
import {gradedAgainst, LABELLED_PLAYGROUND, printedGrade, readJudgement} from '../utils/grade/grade.js'

describe('the grade scores a run against the judgement a person wrote, and says what no label covers', () => {
  const NO_PICTURES: PicturesHeld = {
    held: 'unread',
    reason: 'this grade reads departures a test states, which no run kept a picture of',
  }

  const NOT_COMPARED: Looked['compared'] = null

  const ROUTE = '/pricing-02'

  const WIDTH = 1440

  const REVISION = '1' as Revision

  const REGION = '2547:18348'

  const INTERVAL: WidthRun = {from: 1440, to: 1440, fromEdge: 'range', toEdge: 'range'}

  const MIS_PAIRED_HEADER = '2682:18697'

  const BADGE_WRAPPER = '2682:18698'

  const HEADLINE = '2756:9453'

  const SEPARATOR = '2547:18051'

  const NOBODY_HAS_SEEN = '9999:1'

  const TINTED_ROUTE = '/pricing-01'

  const TINTED_CARD = '2277:14561'

  const TINTED_SIBLING = '2287:90'

  const MOBILE = 375

  const DARK_CIRCLES = ['2682:18660', '2547:17647', '2540:7906', '2540:7913'] as const

  const TOOK_NO_SHOT: Looked = {
    page: null,
    design: null,
    compared: null,
    differences: [],
    unattributed: [],
    pairs: [],
    sides: [],
    unread: [{level: 'shot', at: null, reason: 'this run compared no pictures'}],
  }

  const pair = (design: string, page: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: design},
    right: {model: 'dom', key: page},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const flow = (design: string, page: string): Hint => ({
    kind: 'flow',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    axis: 'row',
    wrap: 'none',
    align: 'start',
    justify: 'start',
  })

  const escape = (design: string, page: string, property: string): Hint => ({
    kind: 'escape',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    property,
    states: {authored: 'nothing-nameable'},
    built: {authored: 'nothing-nameable'},
    read: null,
    departure: {renders: 'oklch(0.145 0 0)', suspect: 'design'},
    why: 'the design states a colour this project cannot express',
  })

  const SYSTEM_STACK = '-apple-system, system-ui, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif'

  const KIT_FACE = 'Google Sans'

  const UNSEEN_STEP = '9999:2'

  const UNSEEN_CORNERS = '9999:3'

  const CASED_STRING = '2547:17696'

  const typeface = (input: {
    readonly design: string
    readonly page: string
    readonly style: string
    readonly stack: string
    readonly step: boolean
  }): Hint => ({
    kind: 'type',
    target: {model: 'dom', key: input.page},
    design: {model: 'fom', key: input.design},
    token: input.step ? {token: '--text-lg', as: 'var(--text-lg)'} : null,
    leading: null,
    tracking: null,
    typeface: {
      states: {family: KIT_FACE, style: input.style},
      asks: {renders: 'deferred', to: '-apple-system', stack: input.stack},
    },
    weight: null,
    measure: null,
    lines: null,
    trim: null,
  })

  const said = (design: string, page: string, renders: string): Hint => ({
    kind: 'text',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    says: 'SEO optimization',
    renders,
    difference: 'different-words',
  })

  const corners = (design: string, page: string): Hint => ({
    kind: 'radius',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    corners: {token: '--radius', as: 'var(--radius)'},
  })

  const pad = (design: string, page: string): Hint => ({
    kind: 'pad',
    target: {model: 'dom', key: page},
    design: {model: 'fom', key: design},
    top: {token: '--spacing-1', as: 'var(--spacing-1)'},
    right: 'unstated',
    bottom: 'unstated',
    left: 'unstated',
  })

  const departs = (hint: Hint, design: string, page: string, observed: string): Delta => ({
    pair: pair(design, page),
    address: {names: 'node', node: {model: 'dom', key: page}},
    hint,
    stands: 'confident',
    honoured: 'violated',
    observed,
    commonRegion: {model: 'fom', key: design},
    expectedByChance: 0.25,
  })

  const departuresFrom = (deltas: readonly Delta[]) =>
    groupedByCause(
      readDepartures({
        route: ROUTE,
        revision: REVISION,
        region: REGION,
        intervals: [{interval: INTERVAL, width: WIDTH, hints: deltas.map((delta) => delta.hint), deltas}],
        pairs: deltas.map((delta) => delta.pair),
        named: [],
        places: [],
        pixels: TOOK_NO_SHOT,
        dom: null,
      }),
    )

  it('names a false finding false, a colour finding real by the family the document states, a labelled finding gone when the run no longer reports it, and a finding nobody has labelled as unaccounted rather than correct', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([
      departs(flow(MIS_PAIRED_HEADER, 'a'), MIS_PAIRED_HEADER, 'a', 'column'),
      departs(escape(HEADLINE, 'b', 'color'), HEADLINE, 'b', 'oklch(0.145 0 0)'),
      departs(pad(BADGE_WRAPPER, 'c'), BADGE_WRAPPER, 'c', '0px'),
      departs(flow(NOBODY_HAS_SEEN, 'd'), NOBODY_HAS_SEEN, 'd', 'column'),
    ])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run).toBeDefined()
    expect(
      run?.false,
      'the inverted flow on the mis-paired header is one of the findings the document counts false',
    ).toBe(1)
    expect(
      run?.real,
      'a colour escape is real by the family the document states, without being listed one by one',
    ).toBe(1)
    expect(run?.wrongNode, 'the pad on the badge wrapper is the right departure at the wrong node').toBe(1)
    expect(
      run?.unaccounted.flatMap((one) => one.seen.map((place) => place.design)),
      'a cause no label covers is accounted for as unjudged, never scored as correct',
    ).toEqual([NOBODY_HAS_SEEN])
    expect(
      run?.gone.some((one) => one.design === '2577:3688'),
      'a finding the judgement names and this run does not report is reported gone',
    ).toBe(true)

    expect(
      grade.unsettled,
      'the three pairs this run did not settle are named, so a grade over one pair is not read as a grade over four',
    ).toHaveLength(3)

    const printed = printedGrade(grade).join('\n')

    expect(printed).toContain('unaccounted, which no label covers and a person must judge next: 1')
    expect(
      printed,
      'the radius prediction names the escape kind as what can carry it, so a run reporting an escape at its node reads unjudged rather than missed: the tool found it and nobody has judged the cause',
    ).toContain('predictions: 1 named, 0 named at the wrong node, 0 missed, 5 nobody has judged yet')
    expect(
      printed,
      'a prediction whose evidence this run does not carry is not scored missed, because nothing here judged it',
    ).toContain('4 casing drift in four Pricing 01 feature strings: judged named, reads unjudged')
  })

  it('settles a finding nobody labelled from the two sides it states, leaves one it cannot read unaccounted rather than real, and reports an evidence reading that goes against a label without applying it', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([
      departs(
        typeface({design: NOBODY_HAS_SEEN, page: 'g', style: 'Medium', stack: SYSTEM_STACK, step: false}),
        NOBODY_HAS_SEEN,
        'g',
        SYSTEM_STACK,
      ),
      departs(
        typeface({design: UNSEEN_STEP, page: 'h', style: 'Medium', stack: `${KIT_FACE}, ${SYSTEM_STACK}`, step: true}),
        UNSEEN_STEP,
        'h',
        '18px',
      ),
      departs(corners(UNSEEN_CORNERS, 'i'), UNSEEN_CORNERS, 'i', '14px'),
      departs(said(CASED_STRING, 'j', 'SEO optimization'), CASED_STRING, 'j', 'SEO optimization'),
    ])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: TINTED_ROUTE, width: MOBILE, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(
      run?.derivedReal,
      'the design states Google Sans and the page asks a stack that never names it, which settles the departure with nobody in the loop',
    ).toBe(1)
    expect(
      run?.real,
      'the real total carries that derived finding beside the one casing string this run reports, which the document labelled real, and nothing it could not read',
    ).toBe(2)
    expect(
      run?.unaccounted.flatMap((one) => one.seen.map((place) => place.design)),
      'a face the page does ask for on a finding that states a step as well, and a radius stated as a token the finding never resolves, are both unjudged rather than guessed into real',
    ).toEqual([UNSEEN_STEP, UNSEEN_CORNERS])
    expect(
      run?.contradicted.map((one) => one.design),
      'the two sides of the casing string agree here, which reads against the real a person wrote for it',
    ).toEqual([CASED_STRING])
    expect(
      run?.derivedFalse,
      'a reading that goes against a label is reported and never counted, because the label is the authority where it exists',
    ).toBe(0)

    const printed = printedGrade(grade).join('\n')

    expect(
      printed,
      'the derived verdict is printed with the two facts that settle it, counted once over its places',
    ).toContain(
      `1 places: a type finding reads real, because the design states ${KIT_FACE} Medium and the page asks ${SYSTEM_STACK}, which defers to -apple-system and never names it, at ${NOBODY_HAS_SEEN}`,
    )
    expect(printed).toContain('findings where the evidence reads against the label a person wrote: 1')
    expect(
      printed,
      'an unjudged finding says why nothing settled it, so it is never shaped like one that reads real',
    ).toContain('unsettled because no rule reads both sides of a radius finding')
    expect(printed).toContain('unaccounted, which no label covers and a person must judge next: 2')
  })

  it('counts a finding a family claims by its kind alone apart from the findings the judgement enumerates, and says what the count is without calling it judged', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([
      departs(escape(HEADLINE, 'b', 'color'), HEADLINE, 'b', 'oklch(0.145 0 0)'),
      departs(escape(NOBODY_HAS_SEEN, 'd', 'color'), NOBODY_HAS_SEEN, 'd', 'oklch(0.145 0 0)'),
    ])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(
      run?.real,
      'the colour family claims a colour escape at any node of its run, so both are scored real and neither is unaccounted',
    ).toBe(2)
    expect(run?.unaccounted).toEqual([])
    expect(run?.enumerated, 'the headline is a member the document lists one by one').toBe(1)
    expect(run?.byFamily, 'the node nobody has seen is claimed by the kind the family names and by nothing else').toBe(
      1,
    )
    expect(run?.familyClaims).toEqual([
      {
        label: 'real',
        kind: 'escape',
        mechanism: 'colour: the kit\u2019s gray ramp against shadcn\u2019s neutrals',
        enumerated: 1,
        byFamily: 1,
      },
    ])
    expect(
      run?.reported.map((one) => one.claimed),
      'each place says how it was claimed, and a place no label covers says that rather than naming a claim',
    ).toEqual(['enumerated', 'covered-by-family'])

    expect(printedGrade(grade).join('\n')).toContain('covered by family alone: 1 of the 2 findings a label covers')
  })

  it('refuses a label that names a property the finding at its own node does not carry, so a radius escape is not scored against a colour mechanism', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([departs(escape(HEADLINE, 'b', 'border-radius'), HEADLINE, 'b', '14px')])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.real, 'a radius escape is not the colour family, even at a node that family lists').toBe(0)
    expect(
      run?.unaccounted.flatMap((one) => one.seen.map((place) => place.design)),
      'an escape of a property no label names is unjudged, not scored against the mechanism that shares its node',
    ).toEqual([HEADLINE])
  })

  it('lets a member that names a property claim the finding of that property at its node', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([
      departs(escape(TINTED_CARD, 'f', 'background-color'), TINTED_CARD, 'f', 'oklab(0.623 -0.0378 -0.2106 / 0.1)'),
    ])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: TINTED_ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.false, 'the tint the alpha mechanism is about is still false at the member that names it').toBe(1)
    expect(run?.unaccounted, 'a member that names its property claims its own finding').toEqual([])
    expect(
      run?.gone.some((one) => one.design === TINTED_CARD),
      'a member whose finding this run reports is not gone',
    ).toBe(false)
    expect(
      run?.gone.some((one) => one.design === TINTED_SIBLING),
      'the sibling member of the same mechanism, which this run does not report, is gone',
    ).toBe(true)
  })

  it('refuses a member that names a property the finding at its node does not carry, so a radius escape is not scored against the alpha mechanism', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([departs(escape(TINTED_CARD, 'f', 'border-radius'), TINTED_CARD, 'f', '14px')])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: TINTED_ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.false, 'a radius escape is not the alpha mechanism, even at the node that mechanism lists').toBe(0)
    expect(
      run?.unaccounted.flatMap((one) => one.seen.map((place) => place.design)),
      'an escape of a property no member names is unjudged, not scored against the mechanism that shares its node',
    ).toEqual([TINTED_CARD])
    expect(
      run?.gone.some((one) => one.design === TINTED_CARD),
      'the background-colour member this run does not report stays gone, however many other escapes its node carries',
    ).toBe(true)
  })

  it('reads the split the document gave as a point while every member of the ambiguous family is reported', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom(
      DARK_CIRCLES.map((design) => departs(escape(design, design, 'color'), design, design, 'oklch(0.145 0 0)')),
    )

    const grade = gradedAgainst({
      judgement,
      runs: [{route: TINTED_ROUTE, width: MOBILE, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.ambiguous, 'all four members of the dark-circle family are reported').toBe(4)
    expect(
      run?.ambiguousReal,
      'the document counts three of the four false and leaves one inside its real total, so with all four reported exactly one of them is real',
    ).toEqual({least: 1, most: 1})
    expect(printedGrade(grade).join('\n')).toContain(
      "ambiguous 4 reported, of which the document's split puts 1 real: it counts 3 of a family of 4 false and the rest inside its real total without naming which, so the fold reconciles to real 1 and false 3",
    )
  })

  it('reads a range, never a negative remainder, when only some members of the ambiguous family are reported', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom(
      DARK_CIRCLES.slice(0, 2).map((design) =>
        departs(escape(design, design, 'color'), design, design, 'oklch(0.145 0 0)'),
      ),
    )

    const grade = gradedAgainst({
      judgement,
      runs: [{route: TINTED_ROUTE, width: MOBILE, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.ambiguous, 'two of the four members of the dark-circle family are reported').toBe(2)
    expect(
      run?.ambiguousFalse,
      'the judgement still counts three of the family false, which is a fact about the family and not about this run',
    ).toBe(3)
    expect(
      run?.ambiguousReal,
      'the document never named which member is which, so two survivors of a family it split three false and one real are between none and one real, and the honest answer is the range',
    ).toEqual({least: 0, most: 1})
    expect(
      printedGrade(grade).join('\n'),
      'the fold states a range rather than subtracting the whole family false count from the survivors, which read -1 real',
    ).toContain(
      "ambiguous 2 reported, of which the document's split puts 0 to 1 real: it counts 3 of a family of 4 false and the rest inside its real total without naming which, so the fold reconciles to real 0 to 1 and false 1 to 2",
    )
  })

  it('keeps a label that names no property matching every finding at its members, whatever property the finding carries', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))

    const departures = departuresFrom([
      departs(escape(SEPARATOR, 'e', 'background-color'), SEPARATOR, 'e', 'oklch(0.922 0 0)'),
    ])

    const grade = gradedAgainst({
      judgement,
      runs: [{route: ROUTE, width: WIDTH, departures, pictures: NO_PICTURES, compared: NOT_COMPARED}],
    })
    const [run] = grade.runs

    expect(run?.false, 'the separator paint is false by a label that names its node and no property at all').toBe(1)
    expect(run?.unaccounted, 'a label with no property orphans nothing').toEqual([])
  })

  it('states the scale the two pictures were compared at and how many of the pixels they share differ, and states nothing where they were never compared', async () => {
    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))
    const departures = departuresFrom([
      departs(escape(SEPARATOR, 'e', 'background-color'), SEPARATOR, 'e', 'oklch(0.922 0 0)'),
    ])
    const compared: Looked['compared'] = {
      region: {x: 0, y: 0, w: 124, h: 170},
      outside: {page: 0, design: 466_344},
      scale: 1024 / 1440,
      differing: 11_187,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'this run states no text mask'},
    }

    const run = {route: ROUTE, width: WIDTH, departures, pictures: NO_PICTURES}
    const printed = printedGrade(gradedAgainst({judgement, runs: [{...run, compared}]})).join('\n')
    const cutApart = printedGrade(gradedAgainst({judgement, runs: [{...run, compared: NOT_COMPARED}]})).join('\n')

    expect(printed, 'a run that compared says so once, over the pairs that compared').toContain(
      'compared pixel for pixel, at the one scale the two pictures came back at: 1 of 1 pairs',
    )
    expect(
      printed,
      'the line carries the scale, the shared region, the differing share and what fell outside it',
    ).toContain(
      '/pricing-02@1440 at 0.711x over 124 by 170 pixels: 11187 of 21080 differing, with 0 page pixels and 466344 design pixels outside what the two pictures share',
    )
    expect(cutApart, 'a run whose pictures were never compared reads as it did before the line existed').not.toContain(
      'compared pixel for pixel',
    )
  })
})
