import {describe, expect, it} from 'vitest'
import {readdir, readFile} from 'node:fs/promises'
import {EscapeSchema} from '../../src/hints/escape.js'
import {HINT_KINDS, HintSchema} from '../../src/hints/hint.js'

describe('the escape valve', () => {
  it('takes what each side authored with a reason, and a departure that names what the page renders beside the side the answer suspects', () => {
    const hint = {
      kind: 'escape',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      property: 'rotate',
      states: {authored: 'variable', variable: 'curve/rotation'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {reads: 'word', said: 'rotated art positioned off a curve'},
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
    expect(
      EscapeSchema.safeParse({...hint, states: {authored: 'nothing-nameable'}}).success,
      'a side that authored nothing a project can name says that, in a shape that carries no value at all',
    ).toBe(true)
    expect(
      EscapeSchema.safeParse({...hint, states: {authored: 'nothing-nameable', px: 368}}).success,
      'and it carries nothing beside that word, so no reader finds a measurement folded into the miss',
    ).toBe(false)
    expect(
      EscapeSchema.safeParse({
        ...hint,
        read: {token: '--radius', property: 'border-radius', declared: 'var(--radius)'},
      }).success,
      'a token the element declared is read from that declaration, so the answer names the declaration it was read from and leaves the element to the target it already carries',
    ).toBe(true)
    expect(
      EscapeSchema.safeParse({...hint, read: undefined}).success,
      'and an answer that read no declaration says so with null, so a token read is never confused with a token nobody looked for',
    ).toBe(false)
    expect(
      EscapeSchema.safeParse({...hint, read: {token: '--radius', property: 'border-radius'}}).success,
      'a read with no declaration behind it is not a read',
    ).toBe(false)
  })

  it('states the measure inside the refusal, where a reader takes it without parsing a clause for it', () => {
    const hint = {
      kind: 'escape',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      property: 'width',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {reads: 'length', px: 368, roles: ['size'], named: [], nearest: null, step: null, base: null},
    }
    expect(
      EscapeSchema.safeParse(hint).success,
      'a length no token names carries the length the design states, because a reader that has to add a token needs the number it would hold',
    ).toBe(true)
    expect(
      EscapeSchema.safeParse({
        ...hint,
        property: 'background-color',
        refused: {
          reads: 'colour',
          agreement: 'differs',
          states: '#111111',
          renders: 'rgb(255, 255, 255)',
          tolerance: 1,
          bound: null,
          rendered: null,
          nearest: null,
          tokens: 0,
          alpha: null,
          unread: null,
        },
      }).success,
      'and a colour carries the colour each side states, for the same reason',
    ).toBe(true)
    expect(
      EscapeSchema.safeParse({...hint, px: 368}).success,
      'the refusal is the one place it is stated, so a second copy beside it is refused',
    ).toBe(false)
    expect(EscapeSchema.safeParse({...hint, states: {authored: 'token', token: '--w-368'}}).success).toBe(true)
  })

  it.each(['px', 'at', 'minChildWidth', 'width'])(
    'refuses an escape carrying %s beside its refusal, whatever a caller names the measure it wants to repeat',
    (field) => {
      const hint = {
        kind: 'escape',
        target: {model: 'dom', key: 'n1'},
        design: {model: 'fom', key: 'n1'},
        property: 'width',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        departure: null,
        refused: {reads: 'unanswered'},
      }
      expect(EscapeSchema.safeParse({...hint, [field]: 368}).success).toBe(false)
    },
  )

  it.each([{}, {reads: 'nothing-the-reader-reads'}, {reads: 'word'}, {reads: 'word', said: '  '}])(
    'refuses a refusal of %j, because the reader says in the vocabulary why it named nothing or says nothing at all',
    (refused) => {
      const hint = {
        kind: 'escape',
        target: {model: 'dom', key: 'n1'},
        design: {model: 'fom', key: 'n1'},
        property: 'rotate',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        read: null,
        departure: null,
        refused,
      }
      expect(EscapeSchema.safeParse(hint).success).toBe(false)
    },
  )
})

describe('the hint union', () => {
  it('holds every kind exactly once and refuses a kind it does not know', () => {
    expect(new Set(HINT_KINDS).size).toBe(HINT_KINDS.length)
    expect(HINT_KINDS).toHaveLength(21)
    expect(
      HintSchema.safeParse({kind: 'margin', target: {model: 'dom', key: 'n1'}, design: {model: 'fom', key: 'n1'}})
        .success,
    ).toBe(false)
  })
})

describe('the vocabulary', () => {
  it('admits a number in two files only', async () => {
    const directory = new URL('../../src/hints/', import.meta.url)
    const files = await readdir(directory)
    const sources = await Promise.all(files.map((file) => readFile(new URL(file, directory), 'utf8')))
    const withNumber = files.filter((file, index) => sources[index]?.includes('z.number(') === true)
    expect(
      withNumber.toSorted(),
      'painted-by states how many levels above the painter sits, which is a structural count rather than an amount the design measured, and refused states the measure the project has no name for, because a reader asked to add a token or write a literal needs the number that token would hold; every other arm names an amount and never measures one, so a finding the project can express hands a reader a name and never a pixel',
    ).toEqual(['painted-by.ts', 'refused.ts'])
  })
})
