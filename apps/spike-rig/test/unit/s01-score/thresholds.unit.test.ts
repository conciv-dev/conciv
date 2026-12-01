import {describe, expect, test} from 'vitest'
import {quadraticKappa, shareWithin} from '../../../src/s01/score/agreement.js'
import {decide, exact, meetsMean, meetsShare} from '../../../src/s01/score/bounds.js'
import {A_B_SHARE, C_MEAN_MIN, C_SHARE, DIFF_RATIO_MAX} from '../../../src/s01/score/limits.js'
import {judgePinD, siteStatus} from '../../../src/s01/score/rebase.js'
import {comparePngs, createComparer} from '../../../src/s01/score/render.js'
import {allSites, measurement, PAIRING, referenceVerdict} from '../../utils/s01-score/measurements.js'
import {pageWithBlackRows} from '../../utils/s01-score/png.js'

describe('the S-01 scorer thresholds', () => {
  test.for([
    ['(a) and (b) at exactly 90 percent (54 of 60)', decide(exact(54), meetsShare(60, A_B_SHARE)), 'pass'],
    ['(a) and (b) at 53 of 60', decide(exact(53), meetsShare(60, A_B_SHARE)), 'fail'],
    ['(a) and (b) at exactly 90 percent (900 of 1000)', decide(exact(900), meetsShare(1000, A_B_SHARE)), 'pass'],
    ['(a) and (b) at 89.9 percent (899 of 1000)', decide(exact(899), meetsShare(1000, A_B_SHARE)), 'fail'],
    ['(c) mean at exactly 4.0', decide(exact(800), meetsMean(100, C_MEAN_MIN)), 'pass'],
    ['(c) mean at 3.99', decide(exact(798), meetsMean(100, C_MEAN_MIN)), 'fail'],
    ['(c) share at 48 of 60', decide(exact(48), meetsShare(60, C_SHARE)), 'pass'],
    ['(c) share at 47 of 60', decide(exact(47), meetsShare(60, C_SHARE)), 'fail'],
    [
      'a bound pair that straddles the threshold',
      decide({lower: 53, upper: 54}, meetsShare(60, A_B_SHARE)),
      'UNDECIDED',
    ],
    ['a bound pair that clears the threshold', decide({lower: 54, upper: 57}, meetsShare(60, A_B_SHARE)), 'pass'],
    ['a bound pair that misses the threshold', decide({lower: 50, upper: 53}, meetsShare(60, A_B_SHARE)), 'fail'],
    [
      '(d) ratio of exactly 0.02',
      siteStatus(measurement('p', 'a.test', {regeneratedVsOriginal: DIFF_RATIO_MAX})),
      'pass',
    ],
    ['(d) ratio of 0.0201', siteStatus(measurement('p', 'a.test', {regeneratedVsOriginal: 0.0201})), 'fail'],
    ['(d) noise floor of exactly 0.002', siteStatus(measurement('p', 'a.test', {noiseFloor: 0.002})), 'pass'],
    ['(d) noise floor of 0.0021', siteStatus(measurement('p', 'a.test', {noiseFloor: 0.0021})), 'noise'],
    ['(d) null score of exactly 0.02', siteStatus(measurement('p', 'a.test', {originalVsUnmodified: 0.02})), 'vacuous'],
    [
      '(d) null score of 0.0201',
      siteStatus(measurement('p', 'a.test', {originalVsUnmodified: 0.0201, emptyVsOriginal: 0.0201})),
      'pass',
    ],
  ])('reads %s', ([, actual, expected]) => {
    expect(actual).toBe(expected)
  })

  test.for([
    [0, 'pass'],
    [16, 'pass'],
    [17, 'fail'],
  ] as const)('the pixel ratio of %i black rows of 800 is read against the 0.02 limit', ([rows, expected]) => {
    const compared = comparePngs(pageWithBlackRows(0), pageWithBlackRows(rows))
    expect(compared.total).toBe(1024000)
    expect(compared.differing).toBe(rows * 1280)
    expect(siteStatus(measurement('p', 'a.test', {regeneratedVsOriginal: compared.ratio}))).toBe(expected)
  })

  test('a Comparer answers a repeated pair as a full decode does, and a pair of corrupt images still throws', () => {
    const white = pageWithBlackRows(0)
    const striped = pageWithBlackRows(40)
    const corrupt = Uint8Array.of(1, 2, 3, 4)
    const comparer = createComparer()
    const first = comparer.compare(white, striped)
    expect(first).toEqual({differing: 40 * 1280, total: 1024000, ratio: (40 * 1280) / 1024000})
    expect(comparer.compare(white, Uint8Array.from(white))).toEqual({differing: 0, total: 1024000, ratio: 0})
    expect(comparer.compare(white, striped)).toBe(first)
    expect(comparer.compare(striped, white)).toEqual(comparePngs(striped, white))
    expect(() => comparePngs(corrupt, corrupt)).toThrow()
  })

  test('quadratic kappa matches a hand computed example and agreement shares count the distance', () => {
    const pairs = [
      {first: 1, second: 1},
      {first: 2, second: 2},
      {first: 3, second: 4},
      {first: 4, second: 4},
      {first: 5, second: 5},
      {first: 5, second: 4},
    ]
    expect(quadraticKappa(pairs)).toBeCloseTo(0.919, 3)
    expect(shareWithin(pairs, 1)).toBe(1)
    expect(shareWithin([...pairs, {first: 1, second: 4}], 1)).toBeCloseTo(6 / 7, 6)
    expect(quadraticKappa([{first: 4, second: 4}])).toBe(1)
  })

  test.for([
    [
      'five of six Variants pass and one fails',
      (site: string) => (site === 'a.test' ? {regeneratedVsOriginal: 0.5} : {}),
      0,
    ],
    [
      'four of six Variants pass and two fail',
      (site: string) => (['a.test', 'c.test'].includes(site) ? {regeneratedVsOriginal: 0.5} : {}),
      1,
    ],
    [
      'one Variant is vacuous and one is noisy',
      (site: string) =>
        site === 'a.test'
          ? {originalVsUnmodified: 0.01, emptyVsOriginal: 0.01}
          : site === 'c.test'
            ? {noiseFloor: 0.5}
            : {},
      2,
    ],
    [
      'a failing site beside a noisy site',
      (site: string) => (site === 'a.test' ? {regeneratedVsOriginal: 0.5} : site === 'b.test' ? {noiseFloor: 0.5} : {}),
      0,
    ],
    ['a Variant that did not run', (site: string) => (site === 'a.test' || site === 'b.test' ? {pin: 'other'} : {}), 2],
    ['every site at the limits', () => ({regeneratedVsOriginal: 0.02, noiseFloor: 0.002}), 0],
  ] as const)('the (d) judgement agrees with rebase-check.ts when %s', ([, fieldsFor, code]) => {
    const records = allSites('p', fieldsFor).filter((record) => record.pin === 'p')
    const mine = judgePinD(PAIRING, records)
    const label =
      mine.verdict === 'UNDECIDED' && mine.reasons.length > 0
        ? `UNDECIDED: ${mine.reasons.join(', ')}`
        : mine.verdict === 'pass'
          ? 'PASS'
          : mine.verdict === 'fail'
            ? 'FAIL'
            : 'UNDECIDED'
    const reference = referenceVerdict(records, 'p')
    expect(reference.line.startsWith(`p (d) ${label} (`)).toBe(true)
    expect(reference.code).toBe(code)
  })
})
