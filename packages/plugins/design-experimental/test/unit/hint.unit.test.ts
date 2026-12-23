import {readFile, readdir} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {EscapeSchema} from '../../src/hints/escape.js'
import {HINT_KINDS, HintSchema} from '../../src/hints/hint.js'

describe('the escape valve', () => {
  it('takes a pixel with a reason, and a departure that names what the page renders beside the side the answer suspects', () => {
    const hint = {
      kind: 'escape',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      property: 'rotate',
      px: 23,
      departure: null,
      variable: null,
      why: 'rotated art positioned off a curve',
    }
    expect(EscapeSchema.safeParse(hint).success).toBe(true)
    expect(EscapeSchema.safeParse({...hint, departure: {renders: 'oklch(0.145 0 0)', suspect: 'design'}}).success).toBe(
      true,
    )
    expect(
      EscapeSchema.safeParse({...hint, departure: {renders: 'oklch(0.145 0 0)', suspect: 'the page'}}).success,
      'the answer suspects the design or says it cannot tell, and names no third thing',
    ).toBe(false)
    expect(
      EscapeSchema.safeParse({...hint, departure: {renders: '', suspect: 'undecided'}}).success,
      'a departure that names no rendered value is a departure against nothing',
    ).toBe(false)
    expect(
      EscapeSchema.safeParse({...hint, departure: undefined}).success,
      'an escape that never looked at the page says so with null, and never by leaving the field out',
    ).toBe(false)
  })

  it.each(['', '   ', '\n'])('refuses a reason of %j', (why) => {
    const hint = {
      kind: 'escape',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      property: 'rotate',
      px: 23,
      departure: null,
      why,
    }
    expect(EscapeSchema.safeParse(hint).success).toBe(false)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('refuses px of %s', (px) => {
    const hint = {
      kind: 'escape',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      property: 'rotate',
      px,
      departure: null,
      why: 'x',
    }
    expect(EscapeSchema.safeParse(hint).success).toBe(false)
  })
})

describe('the hint union', () => {
  it('holds every kind exactly once and refuses a kind it does not know', () => {
    expect(new Set(HINT_KINDS).size).toBe(HINT_KINDS.length)
    expect(HINT_KINDS).toHaveLength(19)
    expect(
      HintSchema.safeParse({kind: 'margin', target: {model: 'dom', key: 'n1'}, design: {model: 'fom', key: 'n1'}})
        .success,
    ).toBe(false)
  })
})

describe('the vocabulary', () => {
  it('admits a number in one file only', async () => {
    const directory = new URL('../../src/hints/', import.meta.url)
    const files = await readdir(directory)
    const sources = await Promise.all(files.map((file) => readFile(new URL(file, directory), 'utf8')))
    const withNumber = files.filter((file, index) => sources[index]?.includes('z.number(') === true)
    expect(
      withNumber.toSorted(),
      'escape states a value no token names and reflow states a width; painted-by states how many levels above the painter sits, which is a structural count rather than an amount the design measured',
    ).toEqual(['escape.ts', 'painted-by.ts', 'reflow.ts'])
  })
})
