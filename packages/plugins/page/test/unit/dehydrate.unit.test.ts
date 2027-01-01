import {describe, expect, test} from 'vitest'
import {dehydrate} from '../../src/dehydrate.js'

describe('an agent reads a value the page computed', () => {
  test('a string over the cap says how much was left out, a string at the cap arrives whole, and an error message says it too', () => {
    const long = 'y'.repeat(5000)

    expect(dehydrate(long)).toBe(`${'y'.repeat(200)}… +4800 more chars`)
    expect(dehydrate('y'.repeat(200))).toBe('y'.repeat(200))
    expect(dehydrate(long, {stringCap: 10})).toBe('yyyyyyyyyy… +4990 more chars')
    expect(dehydrate(long, {stringCap: Number.POSITIVE_INFINITY})).toBe(long)
    expect(dehydrate('abcde', {stringCap: 2.5})).toBe('ab… +3 more chars')
    expect(dehydrate(new Error(long))).toBe(`Error: ${'y'.repeat(200)}… +4800 more chars`)
    expect(dehydrate({note: long})).toEqual({note: `${'y'.repeat(200)}… +4800 more chars`})
  })
})
