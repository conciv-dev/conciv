import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {
  falseSpan,
  gradedAgainst,
  LABELLED_PLAYGROUND,
  printedGrade,
  readJudgement,
  realSpan,
  type GradedRun,
} from '../utils/grade/grade.js'
import {askedThroughTools} from '../utils/grade/through-tools.js'
import {PLAYGROUND_PAIRS} from '../utils/playground/playground-pair.js'

describe('the playground is graded through the tools an agent calls, against the judgement a person wrote', () => {
  const NONE = 0

  const FIRST = 0

  const DIGEST = 'sha256'

  it('asks design_get and design_check for all four pairs, scores the departures they answer with, and reads the two fractions the document states while accounting for every finding', async () => {
    const runs: GradedRun[] = []
    for (const pair of PLAYGROUND_PAIRS) {
      const answers = await Effect.runPromise(askedThroughTools({pair, directory: tempDir('design-graded-')}))

      expect(
        answers.get.regions.map((one) => one.region.key),
        `design_get answered for the region ${pair.variant} governs, with nothing live to reach`,
      ).toEqual([pair.design.node])
      expect(answers.get.unreached, `the ${pair.variant} design was read from its recording`).toEqual([])
      expect(answers.check.verdict, `design_check reached a verdict on ${pair.variant}`).toBe('broken')
      expect(
        answers.check.departures.length,
        'the answer carries the joined departures the grade reads, rather than an internal structure',
      ).toBeGreaterThan(NONE)
      expect(
        answers.check.departures.filter((one) => one.seen.length === NONE),
        'every cause the answer carries names at least one place it was seen at',
      ).toEqual([])

      runs.push({
        route: pair.route,
        width: pair.width,
        departures: answers.check.departures,
        pictures: answers.check.pictures,
        compared: answers.check.pixels.compared,
      })
    }

    const judgement = await Effect.runPromise(readJudgement(LABELLED_PLAYGROUND))
    const REPORTED = judgement.counted.violated
    const REAL = judgement.counted.real
    const WRONG_NODE = judgement.counted.wrongNode
    const FALSE = judgement.counted.false
    const grade = gradedAgainst({judgement, runs})

    expect(grade.unsettled, 'every pair the judgement names was settled').toEqual([])
    expect(
      grade.runs.map(
        (run) =>
          run.enumerated <=
          (judgement.runs.find((one) => one.route === run.route && one.width === run.width)?.violated ?? 0),
      ),
      'no pair reports more findings the judgement enumerates one by one than the document recorded for it, because a fix to a scorer removes those findings and never invents them; a channel that could not fire before reports departures nobody has judged, and those are counted in unaccounted rather than against this ceiling',
    ).toEqual(grade.runs.map(() => true))

    const reported = grade.runs.reduce((held, run) => held + run.violated, NONE)
    const enumerated = grade.runs.reduce((held, run) => held + run.enumerated, NONE)
    const real = realSpan(grade)
    const wrongNode = grade.runs.reduce((held, run) => held + run.wrongNode, NONE)
    const asFalse = falseSpan(grade)
    const unaccounted = grade.runs.flatMap((run) => run.unaccounted)
    const causes = grade.runs.reduce((held, run) => held + run.causes, NONE)

    expect(
      causes,
      'the tools answer in the unit the document is written in: a family set once in the theme is one cause however many nodes render it, so the four pairs report fewer causes than places',
    ).toBeLessThan(reported)

    expect(
      enumerated,
      'no call reports more findings the document enumerated one by one than the 115 it scored; a channel the document never saw fire reports departures nobody has judged, and unaccounted is what guards those',
    ).toBeLessThanOrEqual(REPORTED)
    expect(
      real.most,
      'every finding the judgement calls real is still reported, so no fix buys silence with truth; the document split its ambiguous family without naming which member is which, so the grade reads a range and this is the most of that family which can still be real',
    ).toBeGreaterThanOrEqual(REAL)
    expect(
      wrongNode,
      'a wrong-node finding may stop being reported by being fixed or by being lost, which only a person can tell apart, so this is recorded and not gated',
    ).toBeLessThanOrEqual(WRONG_NODE)
    expect(
      asFalse.least,
      'no fix adds a false finding, and one that removes some is why this is a ceiling; the fewest the ambiguous family can contribute is the floor of the range',
    ).toBeLessThanOrEqual(FALSE)
    expect(
      unaccounted.every((one) => one.seen.length > NONE),
      'a finding no label covers may be a real departure the tool has learnt to find or may be noise, which only a person can tell apart, so this is recorded and not gated; what is gated is that each one says where it was seen, because a finding a person cannot go and look at is not a finding they can judge',
    ).toBe(true)

    const printed = printedGrade(grade).join('\n')

    expect(printed).toContain(
      'predictions: 6 named, 0 named at the wrong node, 0 missed, 0 nobody has judged yet (judged 2/1/3 of 6)',
    )
    expect(printed).toContain('(judged 115)')
    expect(
      printed,
      'the typeface departure the document recorded as missed is found at 72 places and each is settled from the design fact and the page fact the finding itself carries, so it is counted rather than discarded for want of a label',
    ).toContain(
      'of those, 98 carry no label a person wrote and the grade settles them from the two sides the finding itself states, 98 real and 0 false',
    )
    expect(
      printed,
      'the verdict is shown with the evidence that settles it, counted once over its places rather than repeated at each',
    ).toContain(
      '74 places: a type finding reads real, because the design states Google Sans Regular and the page asks -apple-system, system-ui, Segoe UI, Roboto, Helvetica Neue, Noto Sans, Arial, sans-serif, Apple Color Emoji, Segoe UI Emoji, Segoe UI Symbol, Noto Color Emoji, which defers to -apple-system and never names it',
    )
    expect(
      printed,
      'the four casing strings the document labelled real read real from their two sides as well, so nothing the grade derives stands against a person here',
    ).toContain('findings where the evidence reads against the label a person wrote: 0')
    expect(
      printed,
      'the radius and paint findings state a token the finding never resolves against a computed value, and the growth and fill findings name one side only, which no evidence in them settles, so they stay unjudged rather than being guessed into real',
    ).toContain('unaccounted, which no label covers and a person must judge next: 38')
    expect(
      printed,
      'two of that family are reported again, and neither is a colour finding: reading the growth gives the dark-circle instances a second escape, on a length, and the colour label that covers them names no property, so its member claims the length finding too. That lifts the ceiling of the fold without moving its floor, which is the column the bar is held to, and what resolves it is a property on those members in the judgement rather than a channel this package silences',
    ).toContain(
      "ambiguous 2 reported, of which the document's split puts 0 to 2 real: it counts 5 of a family of 7 false and the rest inside its real total without naming which, so the fold reconciles to real 201 to 203 and false 1 to 3",
    )
  })

  it('names the stored pairing it read back and how old it is, and says of a finding whose crops it cut that they are this call\u2019s', async () => {
    const pair = PLAYGROUND_PAIRS[FIRST]
    expect(pair, 'the playground names the pairs this grade asks about').toBeDefined()
    if (pair === undefined) return

    const answers = await Effect.runPromise(askedThroughTools({pair, directory: tempDir('design-pairing-')}))
    const {pairing} = answers.check

    expect(
      pairing.read,
      'the check pairs nothing itself, it reads the pairing design_get wrote back out of the store, and the answer says so beside served, which speaks for the design document the door answered and for nothing else: stored where the code running is the code that settled it, unvouched where this run was made from a working copy of the plugin carrying uncommitted changes, which names no code any commit holds',
    ).toMatch(/^(stored|unvouched)$/)
    if (pairing.read === 'unaged' || pairing.read === 'unpaired') return

    const seen = answers.check.departures.flatMap((group) => group.seen)
    expect(
      [...new Set(seen.map((departure) => departure.ballots.revision))],
      'the revision the answer names at the top is the revision every finding under it was read through, so a reader is told which run the pictures of this answer are filed under',
    ).toEqual([pairing.revision])
    expect(
      Number.isInteger(pairing.age),
      'and it says how old that pairing is in milliseconds, the courtesy served already extends to the design door',
    ).toBe(true)

    const cut = seen.flatMap((departure) =>
      departure.pixels.pictures.pictured === 'unread' || departure.assets.kept !== 'asked' ? [] : [departure.assets],
    )
    expect(cut.length, 'this pair reports findings the pixel pass cropped').toBeGreaterThan(NONE)
    expect(
      [...new Set(cut.map((asked) => asked.took))],
      'a finding whose crops this call cut says fresh, so a reader opening its pictures is holding this run\u2019s bytes rather than a previous run\u2019s under the same revision',
    ).toEqual(['fresh'])
    expect(
      cut.every((asked) => asked.where.includes('region ==')),
      'and the query it names is narrowed to the region the crop was cut in, because a revision outlives a call and another region of it answers the same page node',
    ).toBe(true)
  })

  it('names the folder its pictures are kept in, so the digest one finding states opens as a file nobody had to find by querying the store', async () => {
    const pair = PLAYGROUND_PAIRS[FIRST]
    expect(pair, 'the playground names the pairs this grade asks about').toBeDefined()
    if (pair === undefined) return

    const directory = tempDir('design-pictured-')
    const answers = await Effect.runPromise(askedThroughTools({pair, directory}))
    const held = answers.check.pictures

    expect(
      held,
      'a run that kept the crops of its findings says where it kept them, once for the whole answer',
    ).toEqual({held: 'folder', folder: join(directory, 'store', 'images'), suffix: '.png'})
    if (held.held !== 'folder') return

    const digests = answers.check.departures
      .flatMap((group) => group.seen)
      .flatMap((departure) => (departure.pixels.pictures.pictured === 'unread' ? [] : [departure.pixels.pictures.page]))
    expect(digests.length, 'the findings this pair reports carry a crop of the node they are about').toBeGreaterThan(
      NONE,
    )

    const digest = digests[FIRST]
    if (digest === undefined) return
    const bytes = await readFile(join(held.folder, `${digest}${held.suffix}`))

    expect(
      createHash(DIGEST).update(bytes).digest('hex'),
      'the file the answer names holds the bytes the finding names, so a reader opens the crop and sees the node',
    ).toBe(digest)
  })
})
