import {describe, expect, test} from 'vitest'
import {mainThreadSample, pairSteps} from '../../../src/s02/pairing.js'
import {side, stepped, traced, untraced} from '../../utils/s02/pairs.js'

describe('a load with the extension is paired with the same load without it', () => {
  test('the whole-load difference is with minus without and the script cost comes from the with side', () => {
    const slower = mainThreadSample('warm', 3, {
      withResult: side(traced(130, 12), []),
      withoutResult: side(traced(100, 99), []),
    })
    const faster = mainThreadSample('cold', 0, {
      withResult: {...side(untraced(90), []), report: null},
      withoutResult: side(traced(100, 99), []),
    })

    expect([slower, faster]).toEqual([
      {
        load: 'warm',
        index: 3,
        withMs: 130,
        withoutMs: 100,
        addedMs: 30,
        traceMissing: false,
        scriptMs: 12,
        storageReadMs: 3,
        appliedAtMs: 21,
        opStatuses: ['a:applied'],
      },
      {
        load: 'cold',
        index: 0,
        withMs: 90,
        withoutMs: 100,
        addedMs: -10,
        traceMissing: true,
        scriptMs: null,
        storageReadMs: null,
        appliedAtMs: null,
        opStatuses: [],
      },
    ])
  })

  test('a navigation step pairs with the same step without the extension and a failed step on either side drops out', () => {
    const withSteps = side(traced(1, 1), [
      stepped(traced(50, 2)),
      stepped(traced(70, 1)),
      null,
      stepped(untraced(60), false),
    ])
    const withoutSteps = side(traced(1, 1), [
      stepped(traced(40, 9), false),
      null,
      stepped(traced(30, 9), false),
      stepped(traced(35, 9), false),
    ])

    expect(pairSteps('cold', 1, withSteps.steps, withoutSteps.steps)).toEqual([
      {
        load: 'cold',
        index: 1,
        step: 0,
        applied: true,
        withMs: 50,
        withoutMs: 40,
        addedMs: 10,
        traceMissing: false,
        scriptMs: 2,
      },
      {
        load: 'cold',
        index: 1,
        step: 3,
        applied: false,
        withMs: 60,
        withoutMs: 35,
        addedMs: 25,
        traceMissing: true,
        scriptMs: null,
      },
    ])
  })
})
