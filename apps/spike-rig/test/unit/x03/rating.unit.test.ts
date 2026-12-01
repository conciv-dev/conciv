import {describe, expect, test} from 'vitest'
import {cohenKappa} from '../../../src/x03/kappa.js'
import {buildPackets, joinRatings, type Ratings} from '../../../src/x03/packet.js'
import {pickHandChecked, scoreStageA} from '../../../src/x03/score.js'
import {amendment, eventId, session} from '../../utils/x03/amendments.js'
import {expandMatrix, HAND_COMPUTED, pairs, powered, poweredWithUnparseable, replays} from '../../utils/x03/ratings.js'

describe("Cohen's kappa", () => {
  test('matches the hand-computed 2 raters x 5 point example to 3 decimals', () => {
    const {first, second} = expandMatrix(HAND_COMPUTED.matrix)
    const result = cohenKappa(first, second)
    expect(result.items).toBe(HAND_COMPUTED.items)
    expect(result.observed).toBeCloseTo(HAND_COMPUTED.observed, 4)
    expect(result.expected).toBeCloseTo(HAND_COMPUTED.expected, 4)
    expect(result.kappa).toBeCloseTo(HAND_COMPUTED.kappa, 3)
    expect(result.kappa?.toFixed(3)).toBe('0.808')
  })

  test.for<[string, number[], number[], number | null]>([
    ['perfect agreement over several categories', [1, 2, 3, 4], [1, 2, 3, 4], 1],
    ['agreement no better than chance', [1, 1, 2, 2], [1, 2, 1, 2], 0],
    ['systematic disagreement', [1, 2], [2, 1], -1],
    ['both raters always giving one score', [4, 4, 4], [4, 4, 4], null],
    ['no items', [], [], null],
  ])('%s', ([, first, second, kappa]) => {
    expect(cohenKappa(first, second).kappa).toBe(kappa)
  })

  test('two raters who scored different numbers of items cannot be compared', () => {
    expect(() => cohenKappa([1, 2], [1])).toThrow('different numbers of items')
  })
})

describe('the blind rater packets', () => {
  const recorded = [
    ...session('s1'),
    ...session('s2'),
    ...session('s3'),
    ...session('s1', 2),
    amendment({session: 's4', order: 0, sentence: 'Broken reply.', proposal: false}),
  ]

  test('hold only what a rater needs, in an order of their own, and nothing that names a model, a session or an event', () => {
    const {packets, key} = buildPackets(recorded, 'seed-1')
    expect(packets.A.items).toHaveLength(9)
    expect(packets.B.items).toHaveLength(9)
    const text = JSON.stringify(packets)
    expect(text.match(/EV-|s1|s2|s3|run|claude|model|session/gi)).toBeNull()
    expect(packets.A.items.map((item) => item.item)).toEqual(packets.B.items.map((item) => item.item))
    expect(packets.A.items.map((item) => item.sentence)).not.toEqual(packets.B.items.map((item) => item.sentence))
    expect(Object.keys(key.raters.A)).toHaveLength(9)
    expect(buildPackets(recorded, 'seed-1')).toEqual({packets, key})
    expect(buildPackets(recorded, 'seed-2').packets.A.items.map((item) => item.sentence)).not.toEqual(
      packets.A.items.map((item) => item.sentence),
    )
  })

  test('a superseding amendment shows the sentence it replaces and the spec before it', () => {
    const {packets} = buildPackets(recorded, 'seed-1')
    const superseding = packets.A.items.find((item) => item.decision === 'supersede')
    expect(superseding?.superseded).toEqual(['Make the footer links bigger.'])
    expect(superseding?.specBefore).toEqual(['Hide the cookie banner.', 'Make the footer links bigger.'])
    expect(superseding?.diff).toContain('src/a.css')
  })

  test('the spec before an amendment holds only its own run, however the other run worded the same prompts', () => {
    const runOne = [
      amendment({order: 0, sentence: 'Hide the banner.'}),
      amendment({order: 1, sentence: 'Enlarge footer links.', decision: 'supersede', supersedes: [eventId('s1', 0)]}),
      amendment({order: 2, sentence: 'Shrink the logo.'}),
    ]
    const runTwo = [
      amendment({run: 2, order: 0, sentence: 'Remove the cookie notice.'}),
      amendment({run: 2, order: 1, sentence: 'Make footer links bigger.'}),
      amendment({run: 2, order: 2, sentence: 'Make the logo smaller.'}),
    ]
    const {packets} = buildPackets([...runOne, ...runTwo], 'seed')
    const shown = packets.A.items.map((item) => [item.sentence, item.specBefore, item.superseded]).toSorted()
    expect(shown).toEqual([
      ['Enlarge footer links.', ['Hide the banner.'], ['Hide the banner.']],
      ['Hide the banner.', [], []],
      ['Shrink the logo.', ['Enlarge footer links.'], []],
    ])
  })

  test('ratings join back to the events through the key, and a missing, repeated or unknown item is refused', () => {
    const {packets, key} = buildPackets(recorded, 'seed-1')
    const rate = (rater: 'A' | 'B', score: (index: number) => number): Ratings => ({
      v: 1,
      rater,
      ratings: packets[rater].items.map((item, index) => ({item: item.item, score: score(index)})),
    })
    const joined = joinRatings(
      key,
      rate('A', () => 5),
      rate('B', () => 4),
    )
    expect(joined).toHaveLength(9)
    expect(joined.every((entry) => entry.first === 5 && entry.second === 4)).toBe(true)
    expect(new Set(joined.map((entry) => entry.eventId))).toEqual(new Set(Object.values(key.raters.A)))
    const short = {...rate('B', () => 4), ratings: rate('B', () => 4).ratings.slice(1)}
    expect(() =>
      joinRatings(
        key,
        rate('A', () => 5),
        short,
      ),
    ).toThrow('not scored by both raters')
    const twice = {...rate('B', () => 4), ratings: [...rate('B', () => 4).ratings, {item: 'item-001', score: 3}]}
    expect(() =>
      joinRatings(
        key,
        rate('A', () => 5),
        twice,
      ),
    ).toThrow('twice')
    const stray = {...rate('B', () => 4), ratings: [{item: 'item-999', score: 3}]}
    expect(() =>
      joinRatings(
        key,
        rate('A', () => 5),
        stray,
      ),
    ).toThrow('unknown item')
  })
})

describe('the stage A predicates', () => {
  test.for<[string, number, number, 'pass' | 'fail']>([
    ['exactly 0.8 rated 4 or more by both passes', 160, 0, 'pass'],
    ['159 of 200 fails', 159, 0, 'fail'],
  ])('%s', ([, bothHigh, , expected]) => {
    const ratings = Array.from({length: 200}, (_, index) => ({
      eventId: eventId(`p${index}`, 0),
      first: index < bothHigh ? 5 : 2,
      second: index < bothHigh ? 4 : 1,
    }))
    const score = scoreStageA({amendments: powered(200), ratings, replays: replays(10, 9)})
    expect(score.predicates[0]).toMatchObject({
      id: 'rated_at_least_4_by_both_share',
      value: bothHigh / 200,
      pass: expected === 'pass',
    })
  })

  test('the rated share is out of every first-run amendment, unparseable ones included, and ignores the second run', () => {
    const ratings = Array.from({length: 180}, (_, index) => ({
      eventId: eventId(`p${index + 20}`, 0),
      first: 5,
      second: 4,
    }))
    const amendments = [...poweredWithUnparseable(200, 20), ...powered(50).map((entry) => ({...entry, run: 2}))]
    const score = scoreStageA({amendments, ratings, replays: replays(10, 10)})
    expect(score.predicates[0]).toMatchObject({value: 180 / 200, pass: true})
    expect(score.notes).toContain('amendments 200 (unparseable proposals 20)')
  })

  test.for<[string, number, boolean]>([
    ['9 of 10 sessions replay-equal passes', 9, true],
    ['8 of 10 fails', 8, false],
  ])('%s', ([, equal, pass]) => {
    const score = scoreStageA({amendments: powered(200), ratings: pairs(200, 190, 5, 3), replays: replays(10, equal)})
    expect(score.predicates[1]).toMatchObject({id: 'replay_equal_share', value: equal / 10, pass})
  })

  test('a hand check overrides the automatic comparison for its session', () => {
    const overridden = replays(10, 10).map((entry, index) => (index === 0 ? {...entry, handChecked: false} : entry))
    const score = scoreStageA({amendments: powered(200), ratings: null, replays: overridden})
    expect(score.predicates[1]).toMatchObject({value: 0.9, pass: true})
    const twice = overridden.map((entry, index) => (index < 2 ? {...entry, handChecked: false} : entry))
    expect(scoreStageA({amendments: powered(200), ratings: null, replays: twice}).predicates[1].pass).toBe(false)
  })

  test('kappa is the unweighted Cohen kappa of the joined ratings: agreement passes, chance-level agreement fails', () => {
    const joined = (second: (index: number) => number) =>
      Array.from({length: 200}, (_, index) => ({
        eventId: eventId(`p${index}`, 0),
        first: 1 + (index % 5),
        second: second(index),
      }))
    const agreeing = joined((index) => 1 + (index % 5))
    const chance = joined((index) => 1 + ((index * 3) % 5))
    expect(scoreStageA({amendments: powered(200), ratings: agreeing, replays: []}).predicates[2]).toMatchObject({
      id: 'rater_kappa',
      value: 1,
      pass: true,
    })
    const low = scoreStageA({amendments: powered(200), ratings: chance, replays: []}).predicates[2]
    expect(low).toMatchObject({id: 'rater_kappa', pass: false})
    expect(low.value).toBeCloseTo(0, 10)
  })

  test('raters who always give the same one score leave kappa undecided, never a number', () => {
    const score = scoreStageA({amendments: powered(200), ratings: pairs(200, 200, 5, 3), replays: []})
    expect(score.predicates[2]).toMatchObject({value: null, pass: 'UNDECIDED'})
  })

  test.for<[string, number, boolean]>([
    ['fewer than 200 amendments leaves every predicate undecided', 199, false],
    ['exactly 200 amendments decides them', 200, true],
  ])('%s', ([, count, decided]) => {
    const ratings = Array.from({length: count}, (_, index) => ({
      eventId: eventId(`p${index}`, 0),
      first: 1 + (index % 5),
      second: 1 + (index % 5),
    }))
    const score = scoreStageA({amendments: powered(count), ratings, replays: replays(10, 10)})
    expect(score.predicates.map((entry) => entry.pass !== 'UNDECIDED')).toEqual([decided, decided, decided])
    expect(score.predicates.map((entry) => entry.value !== null)).toEqual([decided, decided, decided])
    expect(score.notes.includes('Fewer than 200')).toBe(!decided)
  })

  test('the exit is fail over undecided over pass', () => {
    const base = {amendments: powered(200), replays: replays(10, 10)}
    const good = Array.from({length: 200}, (_, index) => ({
      eventId: eventId(`p${index}`, 0),
      first: 1 + (index % 5) + 0,
      second: 1 + (index % 5),
    }))
    expect(scoreStageA({...base, ratings: good.map((entry) => ({...entry, first: 5, second: 5}))}).exit).toBe(
      'UNDECIDED',
    )
    expect(scoreStageA({...base, ratings: good}).exit).toBe('fail')
    expect(scoreStageA({...base, ratings: null}).exit).toBe('UNDECIDED')
    expect(scoreStageA({...base, ratings: null, replays: replays(10, 5)}).exit).toBe('fail')
  })

  test('the hand-check sample is one fifth of the sessions, rounded up, and the same every time', () => {
    const ids = Array.from({length: 25}, (_, index) => `s${index}`)
    const picked = pickHandChecked(ids, 'x03')
    expect(picked).toHaveLength(5)
    expect(pickHandChecked(ids, 'x03')).toEqual(picked)
    expect(pickHandChecked(ids.slice(0, 11), 'x03')).toHaveLength(3)
    expect(pickHandChecked([], 'x03')).toEqual([])
  })
})
