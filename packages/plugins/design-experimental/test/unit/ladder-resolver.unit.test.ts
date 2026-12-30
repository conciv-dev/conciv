import {describe, expect, it} from 'vitest'
import type {Size} from '../../src/model/geometry.js'
import type {DesignNaming} from '../../src/model/rung.js'
import {type Components, readComponents} from '../../src/model/paint.js'
import type {Dialect, TokenEntry, UtilityEntry} from '../../src/model/dialect.js'
import {ladderResolver, nearestColourToken} from '../../src/resolve/ladder-resolver.js'

describe('a length the design states is named by a token only where the token states the same number', () => {
  const radiusToken = (input: {readonly name: string; readonly value: string}): TokenEntry => ({
    name: input.name,
    value: input.value,
    scheme: 'any',
    condition: '',
    roles: ['radius'],
    source: 'styles.css',
    from: 'parsed',
  })

  const declaredToken = (input: {readonly name: string; readonly value: string}): TokenEntry => ({
    name: input.name,
    value: input.value,
    scheme: 'any',
    condition: '',
    roles: [],
    source: 'styles.css',
    from: 'parsed',
  })

  const ROUNDED_FULL: UtilityEntry = {
    className: 'rounded-full',
    property: 'border-radius',
    value: 'calc(infinity * 1px)',
    condition: '',
    roles: ['radius'],
    px: null,
    source: 'styles.css',
  }

  const roundedTo = (px: number): UtilityEntry => ({
    className: `rounded-${px}`,
    property: 'border-radius',
    value: `${px}px`,
    condition: '',
    roles: ['radius'],
    px,
    source: 'styles.css',
  })

  const buildDialect = (input: {
    readonly tokens: readonly TokenEntry[]
    readonly utilities: readonly UtilityEntry[]
  }): Dialect => ({
    tokens: input.tokens,
    utilities: input.utilities,
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  })

  const NO_UTILITIES: readonly UtilityEntry[] = []

  const NO_TOKENS: readonly TokenEntry[] = []

  const resolvedAt = (input: {readonly px: number; readonly dialect: Dialect; readonly box?: Size}) =>
    ladderResolver.resolve({
      value: {property: 'border-radius', px: input.px},
      dialect: input.dialect,
      unit: null,
      element: null,
      box: input.box ?? null,
    })

  const PILL: Size = {w: 200, h: 40}

  it('escapes a radius between two tokens rather than naming it for the nearer of them, and names the one that states it exactly', () => {
    const dialect = buildDialect({
      tokens: [radiusToken({name: '--radius-lg', value: '10px'}), radiusToken({name: '--radius-xl', value: '14px'})],
      utilities: NO_UTILITIES,
    })

    expect(
      resolvedAt({px: 12, dialect}),
      'a design authoring 12px states a number neither token states, two pixels from each',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {
        reads: 'length',
        px: 12,
        roles: ['radius'],
        named: ['--radius-lg', '--radius-xl'],
        nearest: {token: '--radius-lg', px: 10, off: 2},
        step: 4,
        base: null,
      },
    })
    expect(resolvedAt({px: 10, dialect}), 'the token that states the number names it').toEqual({
      tier: 'token',
      token: '--radius-lg',
      authored: 'var(--radius-lg)',
    })
    expect(resolvedAt({px: 14, dialect}), 'and so does the token on the other side').toEqual({
      tier: 'token',
      token: '--radius-xl',
      authored: 'var(--radius-xl)',
    })
    expect(
      resolvedAt({px: 10.02, dialect}),
      'the slack that is left is a rounding floor well under a pixel, for the division a rem is read through',
    ).toEqual({tier: 'token', token: '--radius-lg', authored: 'var(--radius-lg)'})
    expect(
      resolvedAt({px: 11, dialect}),
      'a pixel off is a pixel off, and the escape says which token it is off and by how much, so this reads as the two-pixel case above with another off',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {
        reads: 'length',
        px: 11,
        roles: ['radius'],
        named: ['--radius-lg', '--radius-xl'],
        nearest: {token: '--radius-lg', px: 10, off: 1},
        step: 4,
        base: null,
      },
    })

    const classes = buildDialect({tokens: NO_TOKENS, utilities: [roundedTo(10), roundedTo(14)]})

    expect(
      resolvedAt({px: 12, dialect: classes}),
      'a utility class is authored the way a token is, so it names the same numbers and no others',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {reads: 'length', px: 12, roles: ['radius'], named: [], nearest: null, step: null, base: null},
    })
    expect(resolvedAt({px: 14, dialect: classes})).toEqual({tier: 'utility', className: 'rounded-14'})
  })

  it('says no token at all for a radius further from every token than the scale those tokens step by, and names the word the project writes for a corner that is fully round', () => {
    const dialect = buildDialect({
      tokens: [radiusToken({name: '--radius-lg', value: '10px'}), radiusToken({name: '--radius-xl', value: '14px'})],
      utilities: NO_UTILITIES,
    })

    expect(
      resolvedAt({px: 999, dialect}),
      'a radius a hundred times every token the project has is near none of them, so the escape names the vocabulary and no token of it, rather than handing back the least distant one',
    ).toEqual({
      tier: 'escape',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      refused: {
        reads: 'length',
        px: 999,
        roles: ['radius'],
        named: ['--radius-lg', '--radius-xl'],
        nearest: {token: '--radius-xl', px: 14, off: 985},
        step: 4,
        base: null,
      },
    })

    const round = buildDialect({
      tokens: [radiusToken({name: '--radius-lg', value: '10px'}), radiusToken({name: '--radius-xl', value: '14px'})],
      utilities: [ROUNDED_FULL],
    })

    expect(
      resolvedAt({px: 999, dialect: round, box: PILL}),
      'a radius past half the shorter side of the box renders fully round, and the project writes that with a class rather than with a length',
    ).toEqual({tier: 'utility', className: 'rounded-full'})

    expect(
      resolvedAt({px: 999, dialect: round}),
      'and without the box it states no such thing, because what makes a corner fully round is the box it is drawn on',
    ).toMatchObject({tier: 'escape'})

    expect(
      resolvedAt({px: 14, dialect: round, box: PILL}),
      'a radius a token states is named by that token, whatever class the project writes for a round one',
    ).toEqual({tier: 'token', token: '--radius-xl', authored: 'var(--radius-xl)'})
  })

  it('takes the name the design states for itself where the project declares a token of that name at that number, and says the design word where it declares none', () => {
    const declared = buildDialect({
      tokens: [declaredToken({name: '--text-9xl', value: '8rem'})],
      utilities: NO_UTILITIES,
    })
    const styled: DesignNaming = {rung: 'style', name: '9xl/medium'}
    const sized = (px: number) =>
      ladderResolver.resolve({
        value: {property: 'font-size', px},
        dialect: declared,
        unit: null,
        element: null,
        named: styled,
      })

    expect(
      sized(128),
      'the design states the style 9xl/medium and the project declares --text-9xl at the 128px the design states, so the two name one thing and the row says the token rather than nothing',
    ).toEqual({
      tier: 'token',
      token: '--text-9xl',
      authored: 'var(--text-9xl)',
      binds: {rung: 'style', name: '9xl/medium'},
    })

    expect(
      sized(120),
      'a token of that name at another number is no name for this one, so the answer carries the design word and what the project lacks: the token is declared under no role at all, which is the one shape only the style rung can read, and it read it and rejected the number, so the role lookup behind named and nearest never sees it and the project names no font-size token to be near',
    ).toEqual({
      tier: 'bound',
      binds: {rung: 'style', name: '9xl/medium'},
      refused: {reads: 'length', px: 120, roles: ['font-size'], named: [], nearest: null, step: null, base: null},
    })
  })
})

describe('a colour the project does not name carries the nearest token it has only while that token is the same colour', () => {
  const dialect: Dialect = {
    tokens: [
      {
        name: '--ring',
        value: '#0a0a0a',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'styles.css',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const ORANGE: Components = readComponents({r: 251, g: 146, b: 60, a: 1, token: null})

  it('answers no nearest token for a colour plainly another colour, and says the distance it stops at rather than naming the least distant token', () => {
    expect(
      nearestColourToken({value: '#fb923c', dialect}),
      'an orange against a project naming one near black is near nothing it names, and the least distant token of that set is no nearness',
    ).toBeNull()

    const near = nearestColourToken({value: '#0b0b0b', dialect})

    expect(near?.token, 'a colour a reader would call the same colour still answers the token it is near').toBe(
      '--ring',
    )
    expect(near?.deltaE ?? Number.POSITIVE_INFINITY, 'with the distance it stands at beside it').toBeLessThan(1)

    const resolved = ladderResolver.resolve({
      value: {property: 'background-color', color: ORANGE, renders: null, variable: null},
      dialect,
      unit: null,
      element: null,
    })
    const refused = resolved.tier === 'escape' ? resolved.refused : null

    expect(
      refused?.reads === 'colour' ? refused.nearest : 'no colour refusal',
      'the escape names no nearest token past the distance beyond which two colours are not one colour to a reader, so no token of the project is named for a colour none of them states',
    ).toBeNull()
    expect(
      refused?.reads === 'colour' ? refused.tokens : 0,
      'and it still says the project names a colour token, so a reader knows the theme has a palette and not that it has none',
    ).toBe(1)
    expect(
      refused?.reads === 'colour' ? refused.states : '',
      'with the colour the design states, which is the token the theme would have to add',
    ).toBe('#fb923c')
  })
})
